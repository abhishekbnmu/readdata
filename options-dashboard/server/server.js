require('dotenv').config();
const express = require('express');
const cors = require('cors');
const sql = require('mssql');
const nodemailer = require('nodemailer');
const fs = require('fs');
const path = require('path');

const app = express();
const port = Number(process.env.PORT || 4000);

const dbConfig = {
  user: process.env.DB_USER || 'sa',
  password: process.env.DB_PASSWORD || '',
  server: process.env.DB_SERVER || 'SJM-HPLAPTOP2',
  database: process.env.DB_NAME || 'options',
  options: {
    encrypt: false,
    trustServerCertificate: true,
  },
  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30000,
  },
};

if (!dbConfig.password) {
  console.warn('DB_PASSWORD is empty. Set DB_PASSWORD to connect to SQL Server.');
}

app.use(cors());
app.use(express.json({ limit: '50mb' }));

let poolPromise;
let mailTransporter = null;
const TIME_EXIT_MAX_HOLD_MINUTES = Math.max(5, Number(process.env.TIME_EXIT_MAX_HOLD_MINUTES || 75));
const NO_MOVE_EXIT_MINUTES = Math.max(5, Number(process.env.NO_MOVE_EXIT_MINUTES || 25));
const NO_MOVE_EXIT_PCT = Math.max(0.1, Number(process.env.NO_MOVE_EXIT_PCT || 3));
const DAILY_MAX_LOSS_POINTS = -Math.abs(Number(process.env.DAILY_MAX_LOSS_POINTS || 120));
const DAILY_MAX_CONSECUTIVE_LOSSES = Math.max(1, Number(process.env.DAILY_MAX_CONSECUTIVE_LOSSES || 3));
const DAILY_COOLDOWN_MINUTES = Math.max(5, Number(process.env.DAILY_COOLDOWN_MINUTES || 90));
const AUTO_LEARNING_ENABLED = (process.env.AUTO_LEARNING_ENABLED || 'true').toLowerCase() !== 'false';
const AUTO_LEARNING_INTERVAL_MIN = Math.max(5, Number(process.env.AUTO_LEARNING_INTERVAL_MIN || 30));
const AUTO_LEARNING_LOOKBACK_DAYS = Math.max(30, Number(process.env.AUTO_LEARNING_LOOKBACK_DAYS || 365));
const AUTO_LEARNING_RECENT_TRADES = Math.max(10, Number(process.env.AUTO_LEARNING_RECENT_TRADES || 30));
const AUTO_LEARNING_MIN_RECENT_FOR_ROLLBACK = Math.max(10, Number(process.env.AUTO_LEARNING_MIN_RECENT_FOR_ROLLBACK || 20));
const AUTO_LEARNING_EXPECTANCY_DRAWDOWN = Math.abs(Number(process.env.AUTO_LEARNING_EXPECTANCY_DRAWDOWN || 0.25));
const AUTO_LEARNING_WINRATE_DRAWDOWN = Math.abs(Number(process.env.AUTO_LEARNING_WINRATE_DRAWDOWN || 6));
const AUTO_LEARNING_MIN_UPLIFT = Number(process.env.AUTO_LEARNING_MIN_UPLIFT || 0.01);
let autoLearningInProgress = false;

function parseEmailList(value) {
  if (!value || typeof value !== 'string') return [];
  return value
    .split(',')
    .map((email) => email.trim())
    .filter(Boolean);
}

function getMailTransporter() {
  if (mailTransporter) return mailTransporter;

  const user = process.env.ALERT_EMAIL_FROM || '';
  const pass = process.env.ALERT_EMAIL_PASSWORD || '';
  if (!user || !pass) {
    throw new Error('Email sender is not configured. Set ALERT_EMAIL_FROM and ALERT_EMAIL_PASSWORD.');
  }

  mailTransporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass },
  });
  return mailTransporter;
}

function isTradeSignal(signal) {
  return signal && (signal.signal === 'BUY_CE' || signal.signal === 'BUY_PE');
}

function normalizeExpiryTag(expiryType) {
  const raw = String(expiryType || '').trim().toUpperCase();
  if (raw === 'WEEKLY') return 'WEEKLY';
  if (raw === 'MONTHLY') return 'MONTHLY';
  if (raw === 'NEXT_MONTH' || raw === 'NEXTMONTH') return 'NEXT_MONTH';
  return raw || 'UNKNOWN';
}

function normalizeAutoSlot(value) {
  const raw = String(value || '').trim().toUpperCase();
  if (raw === 'WEEKLY') return 'WEEKLY';
  if (raw === 'MONTHLY') return 'MONTHLY';
  if (raw === 'NEXT_MONTH' || raw === 'NEXTMONTH') return 'NEXT_MONTH';
  return null;
}

function toIsoDate(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function parseIsoDateStrict(value) {
  const v = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

function calculateDaysToExpiry(expiryDate) {
  const exp = parseIsoDateStrict(expiryDate);
  if (!exp) return null;
  const now = new Date();
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const end = Date.UTC(exp.getUTCFullYear(), exp.getUTCMonth(), exp.getUTCDate());
  return Math.ceil((end - start) / (1000 * 60 * 60 * 24));
}

function expiryBucket(daysToExpiry) {
  const d = Number(daysToExpiry);
  if (!Number.isFinite(d)) return 'UNKNOWN';
  if (d <= 2) return 'EXPIRY';
  if (d <= 7) return 'WEEKLY_ZONE';
  if (d <= 20) return 'MID_ZONE';
  return 'POSITIONAL';
}

function generateThursdays(startDate, monthsForward = 2) {
  const result = [];
  const start = parseIsoDateStrict(startDate) || new Date();
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + Math.max(1, Number(monthsForward) || 2));
  const d = new Date(start);
  while (d <= end) {
    if (d.getUTCDay() === 4) {
      const test = new Date(d);
      const nextWeek = new Date(test);
      nextWeek.setUTCDate(test.getUTCDate() + 7);
      const isMonthly = nextWeek.getUTCMonth() !== test.getUTCMonth();
      result.push({
        expiryDate: test.toISOString().slice(0, 10),
        isMonthly: isMonthly ? 1 : 0,
      });
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return result;
}

function normalizeFlowBias(value) {
  const raw = String(value || '').trim().toUpperCase();
  if (raw === 'BULLISH' || raw === 'BEARISH' || raw === 'NEUTRAL') return raw;
  return 'UNKNOWN';
}

function normalizeIvBucket(value) {
  const raw = String(value || '').trim().toUpperCase();
  if (raw === 'LOW' || raw === 'MID' || raw === 'HIGH') return raw;
  return 'UNKNOWN';
}

function normalizeMarketRegime(value) {
  const raw = String(value || '').trim().toUpperCase();
  return raw || 'UNKNOWN';
}

function normalizeAdaptiveBucket(value) {
  const raw = String(value || '').trim().toUpperCase();
  if (raw === 'BOOST' || raw === 'REDUCE' || raw === 'NEUTRAL') return raw;
  return 'UNKNOWN';
}

function classifyVixRegime(vixValue) {
  const v = Number(vixValue);
  if (!Number.isFinite(v) || v <= 0) return 'UNKNOWN';
  if (v < 12) return 'LOW';
  if (v < 18) return 'MID';
  if (v < 24) return 'HIGH';
  return 'EXTREME';
}

function parseIndiaVixFromMoneycontrolHtml(html) {
  const text = String(html || '');
  const compact = text.replace(/\s+/g, ' ');
  const candidates = [];
  const pushCandidate = (raw) => {
    const n = Number(String(raw || '').replace(/,/g, '').trim());
    if (Number.isFinite(n) && n >= 5 && n <= 100) candidates.push(n);
  };

  const nearLabel = compact.match(/India\s*VIX[\s\S]{0,220}?(\d{1,2}(?:\.\d{1,2})?)/i);
  if (nearLabel?.[1]) pushCandidate(nearLabel[1]);

  const jsonStyle = compact.match(/"lastPrice"\s*:\s*"?(\\?\d{1,2}(?:\.\d{1,2})?)"?/i);
  if (jsonStyle?.[1]) pushCandidate(jsonStyle[1].replace('\\', ''));

  const numericMatches = compact.match(/\d{1,2}\.\d{1,2}/g) || [];
  for (let i = 0; i < Math.min(25, numericMatches.length); i += 1) {
    pushCandidate(numericMatches[i]);
  }

  if (!candidates.length) return null;
  return candidates[0];
}

function getLatestPdfAttachment() {
  const configuredDir = process.env.ALERT_REPORTS_DIR || 'Report';
  const reportDir = path.resolve(process.cwd(), configuredDir);
  if (!fs.existsSync(reportDir)) return null;

  const pdfFiles = fs
    .readdirSync(reportDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.pdf'))
    .map((entry) => {
      const fullPath = path.join(reportDir, entry.name);
      const stat = fs.statSync(fullPath);
      return {
        filename: entry.name,
        path: fullPath,
        mtimeMs: stat.mtimeMs || 0,
      };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  return pdfFiles[0] || null;
}

function getReportsDir() {
  const configuredDir = process.env.ALERT_REPORTS_DIR || 'Report';
  return path.resolve(process.cwd(), configuredDir);
}

function getPool() {
  if (!poolPromise) {
    poolPromise = sql.connect(dbConfig);
  }
  return poolPromise;
}

async function checkExpiryCoverage(minForwardDays = 45) {
  const pool = await getPool();
  const today = toIsoDate(new Date());
  const req = pool.request();
  req.input('Today', sql.NVarChar(10), today);
  const result = await req.query(`
    SELECT TOP 1 ExpiryDate
    FROM dbo.ExpiryCalendar
    WHERE ExpiryDate >= @Today
    ORDER BY ExpiryDate DESC;
  `);
  const row = result.recordset?.[0] || null;
  if (!row?.ExpiryDate) {
    return { status: 'NO_EXPIRY_CONFIGURED', message: 'No future expiry configured' };
  }
  const daysForward = calculateDaysToExpiry(row.ExpiryDate);
  if (!Number.isFinite(daysForward)) {
    return { status: 'NO_EXPIRY_CONFIGURED', message: 'No future expiry configured' };
  }
  if (daysForward < Math.max(1, Number(minForwardDays) || 45)) {
    return {
      status: 'LOW_EXPIRY_COVERAGE',
      daysForward,
      message: `Only ${daysForward} days expiry coverage left.`,
    };
  }
  return { status: 'OK', daysForward };
}

async function cleanupExpiredExpiryCalendar() {
  const pool = await getPool();
  const today = toIsoDate(new Date());
  const req = pool.request();
  req.input('Today', sql.NVarChar(10), today);
  const result = await req.query(`
    DELETE ec
    FROM dbo.ExpiryCalendar ec
    WHERE ec.ExpiryDate < @Today
      AND NOT EXISTS (
        SELECT 1
        FROM dbo.OptionTradeSignals t
        WHERE t.Status = 'OPEN'
          AND t.ExpiryDate = ec.ExpiryDate
      );
    SELECT @@ROWCOUNT AS deletedRows;
  `);
  return Number(result.recordset?.[0]?.deletedRows || 0);
}

async function ensureSchema() {
  const pool = await getPool();
  await pool.request().batch(`
    IF OBJECT_ID('dbo.OptionChainSnapshots', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.OptionChainSnapshots (
        SnapshotId BIGINT IDENTITY(1,1) PRIMARY KEY,
        ExpiryType NVARCHAR(40) NOT NULL,
        FileName NVARCHAR(260) NOT NULL,
        FileLastModified DATETIME2 NULL,
        SourceFolder NVARCHAR(260) NULL,
        UnderlyingValue FLOAT NULL,
        PreviousClose FLOAT NULL,
        ImportedAt DATETIME2 NOT NULL DEFAULT CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time'))
      );
    END;

    IF COL_LENGTH('dbo.OptionChainSnapshots', 'UnderlyingValue') IS NULL
      ALTER TABLE dbo.OptionChainSnapshots ADD UnderlyingValue FLOAT NULL;

    IF COL_LENGTH('dbo.OptionChainSnapshots', 'PreviousClose') IS NULL
      ALTER TABLE dbo.OptionChainSnapshots ADD PreviousClose FLOAT NULL;

    IF OBJECT_ID('dbo.OptionChainRows', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.OptionChainRows (
        RowId BIGINT IDENTITY(1,1) PRIMARY KEY,
        SnapshotId BIGINT NOT NULL,
        Strike DECIMAL(18, 2) NOT NULL,
        CallOI FLOAT NOT NULL,
        CallOIChange FLOAT NOT NULL,
        CallVolume FLOAT NOT NULL,
        CallIV FLOAT NOT NULL,
        CallLTP FLOAT NOT NULL,
        CallChange FLOAT NOT NULL,
        CallBidQty FLOAT NOT NULL,
        CallBid FLOAT NOT NULL,
        CallAsk FLOAT NOT NULL,
        CallAskQty FLOAT NOT NULL,
        PutBidQty FLOAT NOT NULL,
        PutBid FLOAT NOT NULL,
        PutAsk FLOAT NOT NULL,
        PutAskQty FLOAT NOT NULL,
        PutChange FLOAT NOT NULL,
        PutLTP FLOAT NOT NULL,
        PutIV FLOAT NOT NULL,
        PutVolume FLOAT NOT NULL,
        PutOIChange FLOAT NOT NULL,
        PutOI FLOAT NOT NULL,
        CONSTRAINT FK_OptionChainRows_Snapshot
          FOREIGN KEY (SnapshotId) REFERENCES dbo.OptionChainSnapshots (SnapshotId)
      );
    END;

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_OptionChainSnapshots_Expiry_ImportedAt')
    BEGIN
      CREATE INDEX IX_OptionChainSnapshots_Expiry_ImportedAt
      ON dbo.OptionChainSnapshots (ExpiryType, ImportedAt DESC);
    END;

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_OptionChainRows_Snapshot_Strike')
    BEGIN
      CREATE INDEX IX_OptionChainRows_Snapshot_Strike
      ON dbo.OptionChainRows (SnapshotId, Strike);
    END;

    IF OBJECT_ID('dbo.OptionTradeSignals', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.OptionTradeSignals (
        SignalId BIGINT IDENTITY(1,1) PRIMARY KEY,
        SignalTime DATETIME2 NOT NULL DEFAULT CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time')),
        ExpiryType NVARCHAR(40) NOT NULL,
        SignalType NVARCHAR(10) NOT NULL,
        Strike DECIMAL(18, 2) NOT NULL,
        EntryPrice FLOAT NOT NULL,
        Stoploss FLOAT NOT NULL,
        Target1 FLOAT NOT NULL,
        Target2 FLOAT NOT NULL,
        Target3 FLOAT NULL,
        Confidence INT NULL,
        Strength NVARCHAR(40) NULL,
        SpotPrice FLOAT NULL,
        SnapshotCount INT NULL,
        DataAgeMinutes FLOAT NULL,
        SignalFingerprint NVARCHAR(200) NULL,
        Status NVARCHAR(20) NOT NULL DEFAULT 'OPEN',
        CloseReason NVARCHAR(40) NULL,
        ExitPrice FLOAT NULL,
        PnlPoints FLOAT NULL,
        RMultiple FLOAT NULL,
        LastEvaluatedAt DATETIME2 NULL,
        ClosedAt DATETIME2 NULL,
        Source NVARCHAR(40) NULL,
        MarketRegime NVARCHAR(60) NULL,
        Regime NVARCHAR(60) NULL,
        FlowBias NVARCHAR(20) NULL,
        IVBucket NVARCHAR(20) NULL,
        AdaptiveBucket NVARCHAR(20) NULL,
        AdaptiveMultiplier FLOAT NULL,
        WinProbability FLOAT NULL,
        Probability FLOAT NULL,
        LossProbability FLOAT NULL,
        ExpectedValue FLOAT NULL,
        RiskRewardRatio FLOAT NULL,
        KellyFraction FLOAT NULL,
        EffectiveRiskPercent FLOAT NULL,
        AllocatedCapital FLOAT NULL,
        RollingSharpe FLOAT NULL,
        [Delta] FLOAT NULL,
        NotionalExposure FLOAT NULL,
        GammaAdjusted FLOAT NULL
      );
    END;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'ExpiryDate') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD ExpiryDate NVARCHAR(10) NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'DaysToExpiry') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD DaysToExpiry INT NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'IsMonthly') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD IsMonthly BIT NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'DteBucket') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD DteBucket NVARCHAR(20) NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'MarketRegime') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD MarketRegime NVARCHAR(60) NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'FlowBias') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD FlowBias NVARCHAR(20) NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'IVBucket') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD IVBucket NVARCHAR(20) NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'AdaptiveBucket') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD AdaptiveBucket NVARCHAR(20) NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'AdaptiveMultiplier') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD AdaptiveMultiplier FLOAT NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'IndiaVix') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD IndiaVix FLOAT NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'VixRegime') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD VixRegime NVARCHAR(20) NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'Target3') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD Target3 FLOAT NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'Regime') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD Regime NVARCHAR(60) NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'WinProbability') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD WinProbability FLOAT NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'Probability') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD Probability FLOAT NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'LossProbability') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD LossProbability FLOAT NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'ExpectedValue') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD ExpectedValue FLOAT NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'RiskRewardRatio') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD RiskRewardRatio FLOAT NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'KellyFraction') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD KellyFraction FLOAT NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'EffectiveRiskPercent') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD EffectiveRiskPercent FLOAT NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'AllocatedCapital') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD AllocatedCapital FLOAT NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'RollingSharpe') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD RollingSharpe FLOAT NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'Delta') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD [Delta] FLOAT NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'NotionalExposure') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD NotionalExposure FLOAT NULL;

    IF COL_LENGTH('dbo.OptionTradeSignals', 'GammaAdjusted') IS NULL
      ALTER TABLE dbo.OptionTradeSignals ADD GammaAdjusted FLOAT NULL;

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_OptionTradeSignals_Status_Time')
    BEGIN
      CREATE INDEX IX_OptionTradeSignals_Status_Time
      ON dbo.OptionTradeSignals (Status, SignalTime DESC);
    END;

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_OptionTradeSignals_Expiry_Strike')
    BEGIN
      CREATE INDEX IX_OptionTradeSignals_Expiry_Strike
      ON dbo.OptionTradeSignals (ExpiryType, Strike, SignalTime DESC);
    END;

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_OptionTradeSignals_Regime_Flow_IV')
    BEGIN
      CREATE INDEX IX_OptionTradeSignals_Regime_Flow_IV
      ON dbo.OptionTradeSignals (MarketRegime, FlowBias, IVBucket, ClosedAt DESC);
    END;

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_OptionTradeSignals_ExpiryDate_Time')
    BEGIN
      CREATE INDEX IX_OptionTradeSignals_ExpiryDate_Time
      ON dbo.OptionTradeSignals (ExpiryDate, SignalTime DESC);
    END;

    IF OBJECT_ID('dbo.OptionSignalDecisions', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.OptionSignalDecisions (
        DecisionId BIGINT IDENTITY(1,1) PRIMARY KEY,
        DecisionTime DATETIME2 NOT NULL DEFAULT CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time')),
        ExpiryType NVARCHAR(40) NOT NULL,
        SignalType NVARCHAR(20) NOT NULL,
        Confidence FLOAT NULL,
        Reason NVARCHAR(500) NULL,
        Suggestion NVARCHAR(500) NULL,
        SpotPrice FLOAT NULL,
        SnapshotCount INT NULL,
        DataAgeMinutes FLOAT NULL,
        MarketRegime NVARCHAR(60) NULL,
        FlowBias NVARCHAR(20) NULL,
        IVBucket NVARCHAR(20) NULL,
        AdaptiveBucket NVARCHAR(20) NULL,
        AdaptiveMultiplier FLOAT NULL,
        TriggerMode NVARCHAR(40) NULL,
        StructuralBias NVARCHAR(20) NULL,
        InstitutionalBias NVARCHAR(20) NULL,
        NetFlow FLOAT NULL,
        DaysToExpiry INT NULL,
        IndiaVix FLOAT NULL,
        VixRegime NVARCHAR(20) NULL,
        Fingerprint NVARCHAR(220) NULL,
        PayloadJson NVARCHAR(MAX) NULL
      );
    END;

    IF COL_LENGTH('dbo.OptionSignalDecisions', 'ExpiryDate') IS NULL
      ALTER TABLE dbo.OptionSignalDecisions ADD ExpiryDate NVARCHAR(10) NULL;

    IF COL_LENGTH('dbo.OptionSignalDecisions', 'IsMonthly') IS NULL
      ALTER TABLE dbo.OptionSignalDecisions ADD IsMonthly BIT NULL;

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_OptionSignalDecisions_Time')
    BEGIN
      CREATE INDEX IX_OptionSignalDecisions_Time
      ON dbo.OptionSignalDecisions (DecisionTime DESC, ExpiryType);
    END;

    IF OBJECT_ID('dbo.EngineDiagnostics', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.EngineDiagnostics (
        DiagnosticId BIGINT IDENTITY(1,1) PRIMARY KEY,
        LoggedAt DATETIME2 NOT NULL DEFAULT CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time')),
        SpotPrice FLOAT NULL,
        MarketRegime NVARCHAR(60) NULL,
        StructuralMoveScore FLOAT NULL,
        GammaPressureScore FLOAT NULL,
        DriftPressure FLOAT NULL,
        WinProbability FLOAT NULL,
        ExpectedValue FLOAT NULL,
        SignalGenerated NVARCHAR(20) NULL,
        RejectReason NVARCHAR(500) NULL,
        AvgRange10d FLOAT NULL,
        AvgMove10d FLOAT NULL,
        DataAgeMinutes FLOAT NULL,
        SnapshotCount INT NULL
      );
    END;

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_EngineDiagnostics_LoggedAt')
    BEGIN
      CREATE INDEX IX_EngineDiagnostics_LoggedAt
      ON dbo.EngineDiagnostics (LoggedAt DESC);
    END;

    IF OBJECT_ID('dbo.ExpiryCalendar', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.ExpiryCalendar (
        ExpiryDate NVARCHAR(10) NOT NULL PRIMARY KEY,
        IsMonthly BIT NOT NULL DEFAULT 0,
        AutoSlot NVARCHAR(20) NULL,
        Notes NVARCHAR(500) NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time'))
      );
    END;

    IF COL_LENGTH('dbo.ExpiryCalendar', 'AutoSlot') IS NULL
      ALTER TABLE dbo.ExpiryCalendar ADD AutoSlot NVARCHAR(20) NULL;

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_ExpiryCalendar_ExpiryDate')
    BEGIN
      CREATE INDEX IX_ExpiryCalendar_ExpiryDate
      ON dbo.ExpiryCalendar (ExpiryDate ASC);
    END;

    IF OBJECT_ID('dbo.LearningAutoState', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.LearningAutoState (
        StateKey NVARCHAR(40) NOT NULL PRIMARY KEY,
        IsActive BIT NOT NULL DEFAULT 0,
        ActiveProfileJson NVARCHAR(MAX) NULL,
        ActiveModelJson NVARCHAR(MAX) NULL,
        BackupProfileJson NVARCHAR(MAX) NULL,
        BackupModelJson NVARCHAR(MAX) NULL,
        BaselineExpectancy FLOAT NULL,
        BaselineWinRate FLOAT NULL,
        ModelThreshold FLOAT NULL,
        LastPromotedAt DATETIME2 NULL,
        LastRollbackAt DATETIME2 NULL,
        UpdatedAt DATETIME2 NOT NULL DEFAULT CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time'))
      );
    END;

    IF OBJECT_ID('dbo.LearningAutoRuns', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.LearningAutoRuns (
        RunId BIGINT IDENTITY(1,1) PRIMARY KEY,
        RunAt DATETIME2 NOT NULL DEFAULT CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time')),
        RunTrigger NVARCHAR(40) NOT NULL,
        Status NVARCHAR(20) NOT NULL,
        Action NVARCHAR(20) NOT NULL,
        SampleSize INT NULL,
        TrainSize INT NULL,
        TestSize INT NULL,
        GatePassed BIT NULL,
        UpliftExpectancy FLOAT NULL,
        RecentExpectancy FLOAT NULL,
        RecentWinRate FLOAT NULL,
        Notes NVARCHAR(500) NULL,
        Payload NVARCHAR(MAX) NULL
      );
    END;

    IF OBJECT_ID('dbo.MarketVixSnapshots', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.MarketVixSnapshots (
        VixId BIGINT IDENTITY(1,1) PRIMARY KEY,
        Source NVARCHAR(40) NOT NULL,
        VixValue FLOAT NOT NULL,
        ChangeValue FLOAT NULL,
        ChangePct FLOAT NULL,
        VixRegime NVARCHAR(20) NULL,
        MarketTime NVARCHAR(60) NULL,
        RawPayload NVARCHAR(MAX) NULL,
        FetchedAt DATETIME2 NOT NULL DEFAULT CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time'))
      );
    END;

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_MarketVixSnapshots_FetchedAt')
    BEGIN
      CREATE INDEX IX_MarketVixSnapshots_FetchedAt
      ON dbo.MarketVixSnapshots (FetchedAt DESC);
    END;

    IF OBJECT_ID('dbo.SystemMigrationState', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.SystemMigrationState (
        MigrationKey NVARCHAR(100) NOT NULL PRIMARY KEY,
        AppliedAt DATETIME2 NOT NULL DEFAULT CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time'))
      );
    END;

    IF NOT EXISTS (SELECT 1 FROM dbo.SystemMigrationState WHERE MigrationKey = 'IST_BACKFILL_V1')
    BEGIN
      UPDATE dbo.OptionChainSnapshots
      SET ImportedAt = DATEADD(MINUTE, 330, ImportedAt)
      WHERE ImportedAt IS NOT NULL;

      UPDATE dbo.OptionTradeSignals
      SET
        SignalTime = CASE WHEN SignalTime IS NULL THEN NULL ELSE DATEADD(MINUTE, 330, SignalTime) END,
        LastEvaluatedAt = CASE WHEN LastEvaluatedAt IS NULL THEN NULL ELSE DATEADD(MINUTE, 330, LastEvaluatedAt) END,
        ClosedAt = CASE WHEN ClosedAt IS NULL THEN NULL ELSE DATEADD(MINUTE, 330, ClosedAt) END;

      UPDATE dbo.OptionSignalDecisions
      SET DecisionTime = DATEADD(MINUTE, 330, DecisionTime)
      WHERE DecisionTime IS NOT NULL;

      UPDATE dbo.ExpiryCalendar
      SET CreatedAt = DATEADD(MINUTE, 330, CreatedAt)
      WHERE CreatedAt IS NOT NULL;

      UPDATE dbo.LearningAutoState
      SET
        UpdatedAt = CASE WHEN UpdatedAt IS NULL THEN NULL ELSE DATEADD(MINUTE, 330, UpdatedAt) END,
        LastPromotedAt = CASE WHEN LastPromotedAt IS NULL THEN NULL ELSE DATEADD(MINUTE, 330, LastPromotedAt) END,
        LastRollbackAt = CASE WHEN LastRollbackAt IS NULL THEN NULL ELSE DATEADD(MINUTE, 330, LastRollbackAt) END;

      UPDATE dbo.LearningAutoRuns
      SET RunAt = DATEADD(MINUTE, 330, RunAt)
      WHERE RunAt IS NOT NULL;

      UPDATE dbo.MarketVixSnapshots
      SET FetchedAt = DATEADD(MINUTE, 330, FetchedAt)
      WHERE FetchedAt IS NOT NULL;

      INSERT INTO dbo.SystemMigrationState (MigrationKey)
      VALUES ('IST_BACKFILL_V1');
    END;

    IF NOT EXISTS (SELECT 1 FROM dbo.LearningAutoState WHERE StateKey = 'GLOBAL')
    BEGIN
      INSERT INTO dbo.LearningAutoState (StateKey, IsActive) VALUES ('GLOBAL', 0);
    END;
  `);
}

function buildSignalFingerprint(expiryType, signal) {
  return [
    normalizeExpiryTag(expiryType),
    signal?.signal || '',
    Number(signal?.strike || 0).toFixed(2),
    Number(signal?.entryPrice || 0).toFixed(2),
    Number(signal?.stoploss || 0).toFixed(2),
    Number(signal?.target1 || 0).toFixed(2),
    Number(signal?.target2 || 0).toFixed(2),
    Number(signal?.target3 || 0).toFixed(2),
  ].join('|');
}

function safeRound(value, digits = 2) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const m = 10 ** digits;
  return Math.round(n * m) / m;
}

async function evaluateOpenSignalsForExpiry(expiryType) {
  const normalizedExpiry = normalizeExpiryTag(expiryType);
  const pool = await getPool();
  const request = pool.request();
  request.input('ExpiryType', sql.NVarChar(40), normalizedExpiry);
  const result = await request.query(`
    SELECT
      t.SignalId, t.SignalType, t.Strike, t.EntryPrice, t.Stoploss, t.Target1, t.Target2, t.Target3, t.SignalTime,
      latest.ImportedAt AS SnapshotTime, latest.CallLTP, latest.PutLTP
    FROM dbo.OptionTradeSignals t
    CROSS APPLY (
      SELECT TOP 1 s.ImportedAt, r.CallLTP, r.PutLTP
      FROM dbo.OptionChainSnapshots s
      INNER JOIN dbo.OptionChainRows r ON r.SnapshotId = s.SnapshotId
      WHERE s.ExpiryType = t.ExpiryType
        AND r.Strike = t.Strike
      ORDER BY s.ImportedAt DESC, s.SnapshotId DESC
    ) latest
    WHERE t.Status = 'OPEN'
      AND t.ExpiryType = @ExpiryType;
  `);

  const updates = [];
  for (const row of result.recordset) {
    const currentLtp = row.SignalType === 'BUY_CE' ? num(row.CallLTP) : num(row.PutLTP);
    const entry = num(row.EntryPrice);
    const stop = num(row.Stoploss);
    const t1 = num(row.Target1);
    const t2 = num(row.Target2);
    const t3 = num(row.Target3);

    let closeReason = null;
    if (currentLtp <= stop) closeReason = 'STOPLOSS';
    else if (t3 > 0 && currentLtp >= t3) closeReason = 'TARGET3';
    else if (currentLtp >= t2) closeReason = 'TARGET2';
    else if (currentLtp >= t1) closeReason = 'TARGET1';
    else {
      const signalTs = new Date(row.SignalTime);
      const holdMinutes = Number.isNaN(signalTs.getTime())
        ? 0
        : (Date.now() - signalTs.getTime()) / 60000;
      const movePct = entry > 0 ? Math.abs(((currentLtp - entry) / entry) * 100) : 0;
      if (holdMinutes >= NO_MOVE_EXIT_MINUTES && movePct <= NO_MOVE_EXIT_PCT) {
        closeReason = 'NO_MOVE_EXIT';
      } else if (holdMinutes >= TIME_EXIT_MAX_HOLD_MINUTES) {
        closeReason = 'TIME_EXIT';
      }
    }

    const pnlPoints = safeRound(currentLtp - entry, 2);
    const riskPerTrade = Math.max(0.01, entry - stop);
    const rMultiple = safeRound(pnlPoints / riskPerTrade, 3);
    updates.push({
      signalId: row.SignalId,
      closeReason,
      exitPrice: currentLtp,
      pnlPoints,
      rMultiple,
    });
  }

  for (const u of updates) {
    const upd = pool.request();
    upd.input('SignalId', sql.BigInt, u.signalId);
    upd.input('ExitPrice', sql.Float, u.exitPrice);
    upd.input('PnlPoints', sql.Float, u.pnlPoints);
    upd.input('RMultiple', sql.Float, u.rMultiple);
    upd.input('CloseReason', sql.NVarChar(40), u.closeReason);
    await upd.query(`
      UPDATE dbo.OptionTradeSignals
      SET
        LastEvaluatedAt = CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time')),
        ExitPrice = @ExitPrice,
        PnlPoints = @PnlPoints,
        RMultiple = @RMultiple,
        Status = CASE WHEN @CloseReason IS NULL THEN Status ELSE 'CLOSED' END,
        CloseReason = CASE WHEN @CloseReason IS NULL THEN CloseReason ELSE @CloseReason END,
        ClosedAt = CASE WHEN @CloseReason IS NULL THEN ClosedAt ELSE CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time')) END
      WHERE SignalId = @SignalId;
    `);
  }

  return {
    evaluated: updates.length,
    closed: updates.filter((u) => !!u.closeReason).length,
  };
}

function computeSignalStats(rows) {
  const total = rows.length;
  const wins = rows.filter((r) => num(r.PnlPoints) > 0).length;
  const losses = rows.filter((r) => num(r.PnlPoints) < 0).length;
  const avgWin = wins
    ? rows.filter((r) => num(r.PnlPoints) > 0).reduce((s, r) => s + num(r.PnlPoints), 0) / wins
    : 0;
  const avgLossAbs = losses
    ? Math.abs(rows.filter((r) => num(r.PnlPoints) < 0).reduce((s, r) => s + num(r.PnlPoints), 0) / losses)
    : 0;
  const expectancy = (wins / Math.max(1, total)) * avgWin - (losses / Math.max(1, total)) * avgLossAbs;

  let equity = 0;
  let peak = 0;
  let maxDrawdown = 0;
  rows
    .slice()
    .sort((a, b) => new Date(a.ClosedAt) - new Date(b.ClosedAt))
    .forEach((r) => {
      equity += num(r.PnlPoints);
      peak = Math.max(peak, equity);
      maxDrawdown = Math.max(maxDrawdown, peak - equity);
    });

  return {
    totalTrades: total,
    wins,
    losses,
    winRate: safeRound((wins * 100) / Math.max(1, total), 2),
    avgWin: safeRound(avgWin, 2),
    avgLossAbs: safeRound(avgLossAbs, 2),
    expectancy: safeRound(expectancy, 2),
    maxDrawdownPoints: safeRound(maxDrawdown, 2),
  };
}

function computeRollingSharpeFromRows(rows, rollingWindow = 30) {
  const ordered = (rows || [])
    .slice()
    .sort((a, b) => new Date(a.ClosedAt) - new Date(b.ClosedAt));
  const valid = ordered.filter((r) => {
    const rMult = Number(r?.RMultiple);
    if (!Number.isFinite(rMult)) return false;
    if (r?.WinProbability == null) return true;
    return Number.isFinite(Number(r.WinProbability));
  });
  const sample = valid.slice(-Math.max(1, Number(rollingWindow) || 30));
  if (sample.length < 5) return null;
  const vals = sample.map((r) => Number(r.RMultiple)).filter((n) => Number.isFinite(n));
  if (vals.length < 5) return null;
  const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
  const variance = vals.reduce((s, v) => s + ((v - mean) ** 2), 0) / vals.length;
  const std = Math.sqrt(variance);
  if (!Number.isFinite(std) || std === 0) return null;
  return safeRound(mean / std, 4);
}

function boundedAdaptiveMultiplier(stats) {
  const total = Number(stats?.totalTrades || 0);
  const expectancy = num(stats?.expectancy);
  const winRate = num(stats?.winRate);
  if (total < 12) return 1;
  let m = 1;
  if (expectancy > 0) m += Math.min(0.12, expectancy / 80);
  if (expectancy < 0) m -= Math.min(0.12, Math.abs(expectancy) / 80);
  if (winRate >= 60) m += Math.min(0.08, (winRate - 55) / 100);
  if (winRate <= 42) m -= Math.min(0.08, (45 - winRate) / 100);
  return safeRound(Math.max(0.82, Math.min(1.18, m)), 3);
}

function toBucketObject(rows, key) {
  const out = {};
  for (const row of rows) {
    const k = String(row?.[key] || 'UNKNOWN');
    if (!out[k]) out[k] = [];
    out[k].push(row);
  }
  return out;
}

function summarizeBucketStats(rowsByKey) {
  const out = {};
  Object.entries(rowsByKey).forEach(([k, rows]) => {
    const stats = computeSignalStats(rows);
    const totalTrades = Number(stats.totalTrades || 0);
    const winRate = num(stats.winRate);
    const expectancy = num(stats.expectancy);
    const tradeBlock = totalTrades >= 10 && winRate < 30 && expectancy < 0;
    out[k] = {
      ...stats,
      adaptiveMultiplier: boundedAdaptiveMultiplier(stats),
      tradeBlock,
      blockReason: tradeBlock
        ? `Learning guard: low accuracy (${winRate.toFixed(1)}%) with negative expectancy`
        : null,
    };
  });
  return out;
}

function deriveAdaptiveBucket(multiplier) {
  const m = num(multiplier);
  if (m >= 1.05) return 'BOOST';
  if (m <= 0.95) return 'REDUCE';
  return 'NEUTRAL';
}

function createAdaptiveProfile(rows) {
  const overall = computeSignalStats(rows);
  const overallMultiplier = boundedAdaptiveMultiplier(overall);
  const overallTrades = Number(overall.totalTrades || 0);
  const overallWinRate = num(overall.winRate);
  const overallExpectancy = num(overall.expectancy);
  const byRegime = summarizeBucketStats(toBucketObject(rows, 'MarketRegime'));
  const byFlowBias = summarizeBucketStats(toBucketObject(rows, 'FlowBias'));
  const byIvBucket = summarizeBucketStats(toBucketObject(rows, 'IVBucket'));
  return {
    overall: {
      ...overall,
      adaptiveMultiplier: overallMultiplier,
      tradeBlock: overallTrades >= 16 && overallWinRate < 32 && overallExpectancy < 0,
    },
    byRegime,
    byFlowBias,
    byIvBucket,
    caps: {
      minMultiplier: 0.82,
      maxMultiplier: 1.18,
    },
    thresholdAdjustments: {
      boostCut: 1.05,
      reduceCut: 0.95,
    },
  };
}

function sigmoid(x) {
  return 1 / (1 + Math.exp(-x));
}

function safeLogit(p) {
  const bounded = Math.max(0.001, Math.min(0.999, Number(p) || 0.5));
  return Math.log(bounded / (1 - bounded));
}

function confidenceBucket(conf) {
  const c = Number(conf);
  if (!Number.isFinite(c)) return 'UNKNOWN';
  if (c >= 80) return 'HIGH';
  if (c >= 60) return 'MID';
  return 'LOW';
}

function buildFeatureRows(rows) {
  return rows.map((row) => ({
    ...row,
    Win: num(row.PnlPoints) > 0 ? 1 : 0,
    ConfidenceBucket: confidenceBucket(row.Confidence),
  }));
}

function trainCategoricalModel(trainRows) {
  const wins = trainRows.reduce((s, r) => s + r.Win, 0);
  const total = Math.max(1, trainRows.length);
  const baseProb = (wins + 1) / (total + 2);
  const baseLogit = safeLogit(baseProb);
  const featureKeys = ['SignalType', 'DteBucket', 'MarketRegime', 'FlowBias', 'IVBucket', 'Strength', 'ConfidenceBucket'];
  const effects = {};

  for (const feature of featureKeys) {
    const buckets = {};
    for (const row of trainRows) {
      const key = String(row?.[feature] || 'UNKNOWN');
      if (!buckets[key]) buckets[key] = { wins: 0, total: 0 };
      buckets[key].wins += row.Win;
      buckets[key].total += 1;
    }
    effects[feature] = {};
    Object.entries(buckets).forEach(([key, val]) => {
      const prob = (val.wins + 1) / (val.total + 2);
      const effect = safeLogit(prob) - baseLogit;
      effects[feature][key] = {
        effect: safeRound(Math.max(-1.2, Math.min(1.2, effect)), 4),
        total: val.total,
        winRate: safeRound((val.wins * 100) / Math.max(1, val.total), 2),
      };
    });
  }

  return {
    baseProb: safeRound(baseProb, 4),
    baseLogit: safeRound(baseLogit, 4),
    effects,
  };
}

function predictProbability(model, row) {
  let logit = num(model?.baseLogit);
  const featureKeys = ['SignalType', 'DteBucket', 'MarketRegime', 'FlowBias', 'IVBucket', 'Strength', 'ConfidenceBucket'];
  for (const feature of featureKeys) {
    const key = String(row?.[feature] || 'UNKNOWN');
    const featureEffect = num(model?.effects?.[feature]?.[key]?.effect);
    logit += featureEffect;
  }
  return sigmoid(logit);
}

function computeSubsetMetrics(rows) {
  const total = rows.length;
  if (!total) {
    return { total: 0, winRate: 0, expectancy: 0 };
  }
  const wins = rows.filter((r) => r.Win === 1).length;
  const expectancy = rows.reduce((s, r) => s + num(r.PnlPoints), 0) / Math.max(1, total);
  return {
    total,
    winRate: safeRound((wins * 100) / total, 2),
    expectancy: safeRound(expectancy, 3),
  };
}

function optimizeConfidenceFloor(trainRows, testRows, signalType) {
  const train = trainRows.filter((r) => String(r.SignalType) === signalType);
  const test = testRows.filter((r) => String(r.SignalType) === signalType);
  if (train.length < 40 || test.length < 15) {
    return {
      signalType,
      enabled: false,
      reason: 'Insufficient samples for optimization',
      bestFloor: null,
      test: computeSubsetMetrics(test),
    };
  }

  let best = null;
  for (let floor = 45; floor <= 85; floor += 1) {
    const subset = train.filter((r) => num(r.Confidence) >= floor);
    if (subset.length < 15) continue;
    const metrics = computeSubsetMetrics(subset);
    const coverage = subset.length / train.length;
    const objective = metrics.expectancy * Math.sqrt(Math.max(0.01, coverage));
    if (!best || objective > best.objective) {
      best = { floor, objective, metrics, coverage };
    }
  }

  if (!best) {
    return {
      signalType,
      enabled: false,
      reason: 'No feasible confidence floor found',
      bestFloor: null,
      test: computeSubsetMetrics(test),
    };
  }

  const testBase = computeSubsetMetrics(test);
  const testSubset = computeSubsetMetrics(test.filter((r) => num(r.Confidence) >= best.floor));
  const uplift = safeRound(testSubset.expectancy - testBase.expectancy, 3);
  const gatePassed = testSubset.total >= 8 && uplift > 0;

  return {
    signalType,
    enabled: gatePassed,
    reason: gatePassed ? null : 'Out-of-sample gate failed',
    bestFloor: best.floor,
    train: {
      ...best.metrics,
      coverage: safeRound(best.coverage * 100, 2),
    },
    testBase,
    testSubset,
    upliftExpectancy: uplift,
  };
}

function buildModelLearning(rows) {
  const sorted = rows
    .slice()
    .filter((r) => r.ClosedAt)
    .sort((a, b) => new Date(a.ClosedAt) - new Date(b.ClosedAt));

  if (sorted.length < 120) {
    return {
      enabled: false,
      reason: 'Need at least 120 closed trades for model training',
      sampleSize: sorted.length,
    };
  }

  const splitAt = Math.floor(sorted.length * 0.8);
  const trainRows = buildFeatureRows(sorted.slice(0, splitAt));
  const testRows = buildFeatureRows(sorted.slice(splitAt));
  if (trainRows.length < 80 || testRows.length < 20) {
    return {
      enabled: false,
      reason: 'Insufficient train/test split size',
      sampleSize: sorted.length,
    };
  }

  const model = trainCategoricalModel(trainRows);
  const trainScored = trainRows.map((r) => ({ ...r, Pred: predictProbability(model, r) }));
  const testScored = testRows.map((r) => ({ ...r, Pred: predictProbability(model, r) }));

  let bestThreshold = 0.55;
  let bestObjective = -Infinity;
  for (let t = 0.45; t <= 0.75; t += 0.01) {
    const subset = trainScored.filter((r) => r.Pred >= t);
    if (subset.length < 20) continue;
    const m = computeSubsetMetrics(subset);
    const coverage = subset.length / trainScored.length;
    const objective = m.expectancy * Math.sqrt(Math.max(0.01, coverage));
    if (objective > bestObjective) {
      bestObjective = objective;
      bestThreshold = safeRound(t, 2);
    }
  }

  const testBase = computeSubsetMetrics(testScored);
  const testSubset = computeSubsetMetrics(testScored.filter((r) => r.Pred >= bestThreshold));
  const upliftExpectancy = safeRound(testSubset.expectancy - testBase.expectancy, 3);
  const gatePassed = testSubset.total >= 10 && upliftExpectancy > 0;

  const ceOptimization = optimizeConfidenceFloor(trainRows, testRows, 'BUY_CE');
  const peOptimization = optimizeConfidenceFloor(trainRows, testRows, 'BUY_PE');

  return {
    enabled: gatePassed,
    gatePassed,
    reason: gatePassed ? null : 'Out-of-sample gate failed for model threshold',
    trainedAt: new Date().toISOString(),
    sampleSize: sorted.length,
    split: { train: trainRows.length, test: testRows.length },
    threshold: bestThreshold,
    testBase,
    testSubset,
    upliftExpectancy,
    model,
    optimizedParameters: {
      BUY_CE: ceOptimization,
      BUY_PE: peOptimization,
    },
  };
}

function parseJsonSafe(v, fallback = null) {
  if (v == null) return fallback;
  try {
    return JSON.parse(String(v));
  } catch (_e) {
    return fallback;
  }
}

function createLearningBundle(rows) {
  return {
    ALL: createAdaptiveProfile(rows),
    BUY_CE: createAdaptiveProfile(rows.filter((r) => String(r.SignalType) === 'BUY_CE')),
    BUY_PE: createAdaptiveProfile(rows.filter((r) => String(r.SignalType) === 'BUY_PE')),
    MODEL: buildModelLearning(rows),
  };
}

async function getLearningState(pool) {
  const result = await pool.request().query(`
    SELECT TOP 1 *
    FROM dbo.LearningAutoState
    WHERE StateKey = 'GLOBAL';
  `);
  return result.recordset[0] || null;
}

async function upsertLearningState(pool, statePatch) {
  const req = pool.request();
  req.input('StateKey', sql.NVarChar(40), 'GLOBAL');
  req.input('IsActive', sql.Bit, !!statePatch.IsActive);
  req.input('ActiveProfileJson', sql.NVarChar(sql.MAX), statePatch.ActiveProfileJson ?? null);
  req.input('ActiveModelJson', sql.NVarChar(sql.MAX), statePatch.ActiveModelJson ?? null);
  req.input('BackupProfileJson', sql.NVarChar(sql.MAX), statePatch.BackupProfileJson ?? null);
  req.input('BackupModelJson', sql.NVarChar(sql.MAX), statePatch.BackupModelJson ?? null);
  req.input('BaselineExpectancy', sql.Float, Number.isFinite(Number(statePatch.BaselineExpectancy)) ? Number(statePatch.BaselineExpectancy) : null);
  req.input('BaselineWinRate', sql.Float, Number.isFinite(Number(statePatch.BaselineWinRate)) ? Number(statePatch.BaselineWinRate) : null);
  req.input('ModelThreshold', sql.Float, Number.isFinite(Number(statePatch.ModelThreshold)) ? Number(statePatch.ModelThreshold) : null);
  req.input('LastPromotedAt', sql.DateTime2, statePatch.LastPromotedAt ? new Date(statePatch.LastPromotedAt) : null);
  req.input('LastRollbackAt', sql.DateTime2, statePatch.LastRollbackAt ? new Date(statePatch.LastRollbackAt) : null);
  await req.query(`
    MERGE dbo.LearningAutoState AS target
    USING (SELECT @StateKey AS StateKey) AS src
      ON target.StateKey = src.StateKey
    WHEN MATCHED THEN
      UPDATE SET
        IsActive = @IsActive,
        ActiveProfileJson = @ActiveProfileJson,
        ActiveModelJson = @ActiveModelJson,
        BackupProfileJson = @BackupProfileJson,
        BackupModelJson = @BackupModelJson,
        BaselineExpectancy = @BaselineExpectancy,
        BaselineWinRate = @BaselineWinRate,
        ModelThreshold = @ModelThreshold,
        LastPromotedAt = @LastPromotedAt,
        LastRollbackAt = @LastRollbackAt,
        UpdatedAt = CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time'))
    WHEN NOT MATCHED THEN
      INSERT (
        StateKey, IsActive, ActiveProfileJson, ActiveModelJson, BackupProfileJson, BackupModelJson,
        BaselineExpectancy, BaselineWinRate, ModelThreshold, LastPromotedAt, LastRollbackAt
      )
      VALUES (
        @StateKey, @IsActive, @ActiveProfileJson, @ActiveModelJson, @BackupProfileJson, @BackupModelJson,
        @BaselineExpectancy, @BaselineWinRate, @ModelThreshold, @LastPromotedAt, @LastRollbackAt
      );
  `);
}

async function insertLearningRun(pool, payload) {
  const req = pool.request();
  req.input('RunTrigger', sql.NVarChar(40), String(payload.trigger || 'UNKNOWN'));
  req.input('Status', sql.NVarChar(20), String(payload.status || 'OK'));
  req.input('Action', sql.NVarChar(20), String(payload.action || 'SKIPPED'));
  req.input('SampleSize', sql.Int, Number.isFinite(Number(payload.sampleSize)) ? Number(payload.sampleSize) : null);
  req.input('TrainSize', sql.Int, Number.isFinite(Number(payload.trainSize)) ? Number(payload.trainSize) : null);
  req.input('TestSize', sql.Int, Number.isFinite(Number(payload.testSize)) ? Number(payload.testSize) : null);
  req.input('GatePassed', sql.Bit, payload.gatePassed == null ? null : !!payload.gatePassed);
  req.input('UpliftExpectancy', sql.Float, Number.isFinite(Number(payload.upliftExpectancy)) ? Number(payload.upliftExpectancy) : null);
  req.input('RecentExpectancy', sql.Float, Number.isFinite(Number(payload.recentExpectancy)) ? Number(payload.recentExpectancy) : null);
  req.input('RecentWinRate', sql.Float, Number.isFinite(Number(payload.recentWinRate)) ? Number(payload.recentWinRate) : null);
  req.input('Notes', sql.NVarChar(500), payload.notes ? String(payload.notes).slice(0, 500) : null);
  req.input('Payload', sql.NVarChar(sql.MAX), payload.payload ? JSON.stringify(payload.payload) : null);
  await req.query(`
    INSERT INTO dbo.LearningAutoRuns (
      RunTrigger, Status, Action, SampleSize, TrainSize, TestSize, GatePassed, UpliftExpectancy,
      RecentExpectancy, RecentWinRate, Notes, Payload
    )
    VALUES (
      @RunTrigger, @Status, @Action, @SampleSize, @TrainSize, @TestSize, @GatePassed, @UpliftExpectancy,
      @RecentExpectancy, @RecentWinRate, @Notes, @Payload
    );
  `);
}

async function fetchClosedSignals(pool, days) {
  const req = pool.request();
  req.input('Days', sql.Int, days);
  const result = await req.query(`
    SELECT
      SignalType, PnlPoints, RMultiple, WinProbability, CloseReason, ClosedAt, Confidence, Strength,
      ISNULL(DteBucket, 'UNKNOWN') AS DteBucket,
      ISNULL(MarketRegime, 'UNKNOWN') AS MarketRegime,
      ISNULL(FlowBias, 'UNKNOWN') AS FlowBias,
      ISNULL(IVBucket, 'UNKNOWN') AS IVBucket
    FROM dbo.OptionTradeSignals
    WHERE Status = 'CLOSED'
      AND ClosedAt >= DATEADD(DAY, -@Days, CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time')));
  `);
  return result.recordset || [];
}

async function fetchRecentClosedSignals(pool, limitCount) {
  const req = pool.request();
  req.input('LimitCount', sql.Int, limitCount);
  const result = await req.query(`
    SELECT TOP (@LimitCount)
      SignalType, PnlPoints, RMultiple, WinProbability, CloseReason, ClosedAt, Confidence, Strength,
      ISNULL(DteBucket, 'UNKNOWN') AS DteBucket,
      ISNULL(MarketRegime, 'UNKNOWN') AS MarketRegime,
      ISNULL(FlowBias, 'UNKNOWN') AS FlowBias,
      ISNULL(IVBucket, 'UNKNOWN') AS IVBucket
    FROM dbo.OptionTradeSignals
    WHERE Status = 'CLOSED'
    ORDER BY ClosedAt DESC, SignalId DESC;
  `);
  return (result.recordset || []).slice().reverse();
}

async function runAutoLearningCycle({ trigger = 'SCHEDULE', force = false } = {}) {
  if (!AUTO_LEARNING_ENABLED && !force) {
    return { ok: false, skipped: true, reason: 'AUTO_LEARNING_ENABLED=false' };
  }
  if (autoLearningInProgress) {
    return { ok: false, skipped: true, reason: 'Auto-learning run already in progress' };
  }

  autoLearningInProgress = true;
  try {
    const pool = await getPool();
    const rows = await fetchClosedSignals(pool, AUTO_LEARNING_LOOKBACK_DAYS);
    const learningBundle = createLearningBundle(rows);
    const model = learningBundle.MODEL || {};
    const split = model.split || {};
    const gatePassed = !!model.gatePassed && num(model.upliftExpectancy) >= AUTO_LEARNING_MIN_UPLIFT;
    const currentState = await getLearningState(pool);
    const activeProfile = parseJsonSafe(currentState?.ActiveProfileJson, null);
    const activeModel = parseJsonSafe(currentState?.ActiveModelJson, null);

    let action = 'SKIPPED';
    let notes = 'No change';
    const recentRows = await fetchRecentClosedSignals(pool, AUTO_LEARNING_RECENT_TRADES);
    const recentStats = computeSignalStats(recentRows);
    const baselineExpectancy = num(currentState?.BaselineExpectancy);
    const baselineWinRate = num(currentState?.BaselineWinRate);

    const degradeExpectancy =
      Number(recentStats.totalTrades || 0) >= AUTO_LEARNING_MIN_RECENT_FOR_ROLLBACK &&
      baselineExpectancy !== 0 &&
      num(recentStats.expectancy) < baselineExpectancy - AUTO_LEARNING_EXPECTANCY_DRAWDOWN;
    const degradeWinRate =
      Number(recentStats.totalTrades || 0) >= AUTO_LEARNING_MIN_RECENT_FOR_ROLLBACK &&
      baselineWinRate > 0 &&
      num(recentStats.winRate) < baselineWinRate - AUTO_LEARNING_WINRATE_DRAWDOWN;

    if (currentState?.IsActive && (degradeExpectancy || degradeWinRate)) {
      const rollbackTargetProfile = parseJsonSafe(currentState.BackupProfileJson, null);
      const rollbackTargetModel = parseJsonSafe(currentState.BackupModelJson, null);
      if (rollbackTargetProfile && rollbackTargetModel) {
        await upsertLearningState(pool, {
          IsActive: true,
          ActiveProfileJson: JSON.stringify(rollbackTargetProfile),
          ActiveModelJson: JSON.stringify(rollbackTargetModel),
          BackupProfileJson: currentState.BackupProfileJson,
          BackupModelJson: currentState.BackupModelJson,
          BaselineExpectancy: num(rollbackTargetModel?.testSubset?.expectancy),
          BaselineWinRate: num(rollbackTargetModel?.testSubset?.winRate),
          ModelThreshold: num(rollbackTargetModel?.threshold),
          LastPromotedAt: currentState.LastPromotedAt,
          LastRollbackAt: new Date().toISOString(),
        });
        action = 'ROLLED_BACK';
        notes = 'Recent live performance degraded; rollback to previous profile';
      } else {
        await upsertLearningState(pool, {
          IsActive: false,
          ActiveProfileJson: null,
          ActiveModelJson: null,
          BackupProfileJson: currentState?.BackupProfileJson || null,
          BackupModelJson: currentState?.BackupModelJson || null,
          BaselineExpectancy: null,
          BaselineWinRate: null,
          ModelThreshold: null,
          LastPromotedAt: currentState?.LastPromotedAt || null,
          LastRollbackAt: new Date().toISOString(),
        });
        action = 'ROLLED_BACK';
        notes = 'Recent live performance degraded; no backup profile available';
      }
    } else if (gatePassed) {
      const existingThreshold = num(activeModel?.threshold);
      const nextThreshold = num(model.threshold);
      const existingUplift = num(activeModel?.upliftExpectancy);
      const nextUplift = num(model.upliftExpectancy);
      const materiallyBetter =
        !currentState?.IsActive ||
        nextUplift > existingUplift + 0.01 ||
        Math.abs(nextThreshold - existingThreshold) >= 0.01;

      if (materiallyBetter) {
        await upsertLearningState(pool, {
          IsActive: true,
          ActiveProfileJson: JSON.stringify({
            ALL: learningBundle.ALL,
            BUY_CE: learningBundle.BUY_CE,
            BUY_PE: learningBundle.BUY_PE,
          }),
          ActiveModelJson: JSON.stringify(model),
          BackupProfileJson: activeProfile ? JSON.stringify(activeProfile) : null,
          BackupModelJson: activeModel ? JSON.stringify(activeModel) : null,
          BaselineExpectancy: num(model?.testSubset?.expectancy),
          BaselineWinRate: num(model?.testSubset?.winRate),
          ModelThreshold: nextThreshold,
          LastPromotedAt: new Date().toISOString(),
          LastRollbackAt: currentState?.LastRollbackAt || null,
        });
        action = 'PROMOTED';
        notes = 'New learning profile promoted after out-of-sample gate';
      } else {
        notes = 'Gate passed but no material improvement vs active profile';
      }
    } else {
      notes = model?.reason || 'Out-of-sample gate did not pass';
    }

    await insertLearningRun(pool, {
      trigger,
      status: 'OK',
      action,
      sampleSize: rows.length,
      trainSize: split.train,
      testSize: split.test,
      gatePassed,
      upliftExpectancy: num(model?.upliftExpectancy),
      recentExpectancy: num(recentStats.expectancy),
      recentWinRate: num(recentStats.winRate),
      notes,
      payload: {
        model,
        recentStats,
        limits: {
          rollbackMinRecent: AUTO_LEARNING_MIN_RECENT_FOR_ROLLBACK,
          expectancyDrawdown: AUTO_LEARNING_EXPECTANCY_DRAWDOWN,
          winRateDrawdown: AUTO_LEARNING_WINRATE_DRAWDOWN,
        },
      },
    });

    return {
      ok: true,
      action,
      gatePassed,
      sampleSize: rows.length,
      upliftExpectancy: num(model?.upliftExpectancy),
      notes,
    };
  } catch (error) {
    try {
      const pool = await getPool();
      await insertLearningRun(pool, {
        trigger,
        status: 'ERROR',
        action: 'SKIPPED',
        notes: error.message || 'Auto-learning failed',
      });
    } catch (_e) {}
    return { ok: false, error: error.message };
  } finally {
    autoLearningInProgress = false;
  }
}

function csvCell(value) {
  if (value === null || value === undefined) return '';
  const s = String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function toIstDayKey(dateLike) {
  const d = new Date(dateLike);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  if (!y || !m || !day) return null;
  return `${y}-${m}-${day}`;
}

async function getDailyRiskState() {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT
      SignalId, SignalType, PnlPoints, RMultiple, ClosedAt
    FROM dbo.OptionTradeSignals
    WHERE Status = 'CLOSED'
      AND ClosedAt >= DATEADD(HOUR, -36, CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time')))
    ORDER BY ClosedAt ASC, SignalId ASC;
  `);

  const now = new Date();
  const todayIst = toIstDayKey(now);
  const todayRows = (result.recordset || []).filter((row) => toIstDayKey(row.ClosedAt) === todayIst);
  const dailyPnlPoints = safeRound(todayRows.reduce((s, r) => s + num(r.PnlPoints), 0), 2);
  const dailyR = safeRound(todayRows.reduce((s, r) => s + num(r.RMultiple), 0), 3);
  const closedTradesToday = todayRows.length;

  let consecutiveLosses = 0;
  for (let i = todayRows.length - 1; i >= 0; i -= 1) {
    const pnl = num(todayRows[i].PnlPoints);
    if (pnl < 0) consecutiveLosses += 1;
    else break;
  }

  const lastClosedAt = todayRows.length ? todayRows[todayRows.length - 1].ClosedAt : null;
  const minutesSinceLastClose = lastClosedAt
    ? safeRound((now.getTime() - new Date(lastClosedAt).getTime()) / 60000, 1)
    : null;

  const reasons = [];
  if (dailyPnlPoints <= DAILY_MAX_LOSS_POINTS) {
    reasons.push(`Daily loss limit hit (${dailyPnlPoints} <= ${DAILY_MAX_LOSS_POINTS})`);
  }
  if (
    consecutiveLosses >= DAILY_MAX_CONSECUTIVE_LOSSES &&
    minutesSinceLastClose !== null &&
    minutesSinceLastClose <= DAILY_COOLDOWN_MINUTES
  ) {
    reasons.push(`Cooldown active after ${consecutiveLosses} consecutive losses (${minutesSinceLastClose} min)`);
  }

  return {
    blocked: reasons.length > 0,
    reasons,
    limits: {
      dailyMaxLossPoints: DAILY_MAX_LOSS_POINTS,
      maxConsecutiveLosses: DAILY_MAX_CONSECUTIVE_LOSSES,
      cooldownMinutes: DAILY_COOLDOWN_MINUTES,
    },
    metrics: {
      dailyPnlPoints,
      dailyR,
      closedTradesToday,
      consecutiveLosses,
      minutesSinceLastClose,
      istDay: todayIst,
    },
  };
}

function normalizeRow(row) {
  return {
    strike: num(row.strike),
    call: {
      oi: num(row.call?.oi),
      oiChange: num(row.call?.oiChange),
      volume: num(row.call?.volume),
      iv: num(row.call?.iv),
      ltp: num(row.call?.ltp),
      change: num(row.call?.change),
      bidQty: num(row.call?.bidQty),
      bid: num(row.call?.bid),
      ask: num(row.call?.ask),
      askQty: num(row.call?.askQty),
    },
    put: {
      bidQty: num(row.put?.bidQty),
      bid: num(row.put?.bid),
      ask: num(row.put?.ask),
      askQty: num(row.put?.askQty),
      change: num(row.put?.change),
      ltp: num(row.put?.ltp),
      iv: num(row.put?.iv),
      volume: num(row.put?.volume),
      oiChange: num(row.put?.oiChange),
      oi: num(row.put?.oi),
    },
  };
}

app.get('/api/health', async (_req, res) => {
  try {
    const pool = await getPool();
    await pool.request().query('SELECT 1 AS ok');
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

function buildNseHeaders(cookieHeader = '') {
  return {
    'user-agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    accept: 'application/json, text/plain, */*',
    'accept-language': 'en-US,en;q=0.9',
    referer: 'https://www.nseindia.com/option-chain',
    origin: 'https://www.nseindia.com',
    ...(cookieHeader ? { cookie: cookieHeader } : {}),
  };
}

async function fetchNseJson(url) {
  const warmup = await fetch('https://www.nseindia.com/option-chain', {
    headers: buildNseHeaders(),
  });
  const cookie = warmup.headers.get('set-cookie') || '';

  const response = await fetch(url, {
    headers: buildNseHeaders(cookie),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`NSE fetch failed (${response.status}): ${text.slice(0, 400)}`);
  }

  return response.json();
}

async function fetchIndiaVixFromNse() {
  const data = await fetchNseJson('https://www.nseindia.com/api/allIndices');
  const rows = Array.isArray(data?.data) ? data.data : [];
  const row = rows.find((r) => String(r?.index || '').trim().toUpperCase() === 'INDIA VIX');
  if (!row) return null;
  const value = Number(row?.last);
  const changeValue = Number(row?.variation);
  const changePct = Number(row?.percentChange);
  if (!Number.isFinite(value) || value <= 0) return null;
  return {
    source: 'NSE',
    vixValue: value,
    changeValue: Number.isFinite(changeValue) ? changeValue : null,
    changePct: Number.isFinite(changePct) ? changePct : null,
    marketTime: row?.timeVal || null,
    rawPayload: row,
  };
}

async function fetchIndiaVixFromMoneycontrol() {
  const response = await fetch('https://www.moneycontrol.com/indian-indices/india-vix-36.html', {
    headers: {
      'user-agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'accept-language': 'en-US,en;q=0.9',
    },
  });
  if (!response.ok) {
    throw new Error(`Moneycontrol fetch failed (${response.status})`);
  }
  const html = await response.text();
  const vixValue = parseIndiaVixFromMoneycontrolHtml(html);
  if (!Number.isFinite(Number(vixValue)) || Number(vixValue) <= 0) {
    throw new Error('Unable to parse India VIX from Moneycontrol');
  }
  return {
    source: 'MONEYCONTROL',
    vixValue: Number(vixValue),
    changeValue: null,
    changePct: null,
    marketTime: null,
    rawPayload: { parsedFrom: 'html' },
  };
}

async function saveIndiaVixSnapshot(vixPayload) {
  const pool = await getPool();
  const req = pool.request();
  req.input('Source', sql.NVarChar(40), String(vixPayload?.source || 'UNKNOWN'));
  req.input('VixValue', sql.Float, Number(vixPayload?.vixValue || 0));
  req.input('ChangeValue', sql.Float, Number.isFinite(Number(vixPayload?.changeValue)) ? Number(vixPayload?.changeValue) : null);
  req.input('ChangePct', sql.Float, Number.isFinite(Number(vixPayload?.changePct)) ? Number(vixPayload?.changePct) : null);
  req.input('VixRegime', sql.NVarChar(20), classifyVixRegime(vixPayload?.vixValue));
  req.input('MarketTime', sql.NVarChar(60), vixPayload?.marketTime ? String(vixPayload.marketTime) : null);
  req.input('RawPayload', sql.NVarChar(sql.MAX), vixPayload?.rawPayload ? JSON.stringify(vixPayload.rawPayload) : null);
  const result = await req.query(`
    INSERT INTO dbo.MarketVixSnapshots (
      Source, VixValue, ChangeValue, ChangePct, VixRegime, MarketTime, RawPayload
    )
    OUTPUT INSERTED.VixId, INSERTED.Source, INSERTED.VixValue, INSERTED.ChangeValue, INSERTED.ChangePct, INSERTED.VixRegime, INSERTED.MarketTime, INSERTED.FetchedAt
    VALUES (
      @Source, @VixValue, @ChangeValue, @ChangePct, @VixRegime, @MarketTime, @RawPayload
    );
  `);
  return result.recordset?.[0] || null;
}

app.post('/api/external/fetch-option-chain', async (req, res) => {
  const { url } = req.body || {};
  if (!url || typeof url !== 'string') {
    return res.status(400).json({ error: 'url is required' });
  }

  try {
    const data = await fetchNseJson(url);
    res.json({ ok: true, data });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/snapshots/import', async (req, res) => {
  const {
    expiryType,
    fileName,
    fileLastModified,
    sourceFolder,
    underlyingValue = null,
    previousClose = null,
    rows,
  } = req.body || {};

  if (!expiryType || !fileName || !Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({
      error: 'expiryType, fileName and non-empty rows are required',
    });
  }

  const normalizedRows = rows.map(normalizeRow).filter((r) => r.strike > 0);
  if (normalizedRows.length === 0) {
    return res.status(400).json({ error: 'No valid rows found to import' });
  }

  const pool = await getPool();
  const tx = new sql.Transaction(pool);

  try {
    await tx.begin();

    const snapshotReq = new sql.Request(tx);
    snapshotReq.input('ExpiryType', sql.NVarChar(40), String(expiryType));
    snapshotReq.input('FileName', sql.NVarChar(260), String(fileName));
    snapshotReq.input('FileLastModified', sql.DateTime2, fileLastModified ? new Date(fileLastModified) : null);
    snapshotReq.input('SourceFolder', sql.NVarChar(260), sourceFolder ? String(sourceFolder) : null);
    snapshotReq.input('UnderlyingValue', sql.Float, Number.isFinite(Number(underlyingValue)) ? Number(underlyingValue) : null);
    snapshotReq.input('PreviousClose', sql.Float, Number.isFinite(Number(previousClose)) ? Number(previousClose) : null);

    const snapshotResult = await snapshotReq.query(`
      INSERT INTO dbo.OptionChainSnapshots (ExpiryType, FileName, FileLastModified, SourceFolder, UnderlyingValue, PreviousClose)
      OUTPUT INSERTED.SnapshotId
      VALUES (@ExpiryType, @FileName, @FileLastModified, @SourceFolder, @UnderlyingValue, @PreviousClose);
    `);

    const snapshotId = snapshotResult.recordset[0].SnapshotId;

    for (const row of normalizedRows) {
      const rowReq = new sql.Request(tx);
      rowReq.input('SnapshotId', sql.BigInt, snapshotId);
      rowReq.input('Strike', sql.Decimal(18, 2), row.strike);
      rowReq.input('CallOI', sql.Float, row.call.oi);
      rowReq.input('CallOIChange', sql.Float, row.call.oiChange);
      rowReq.input('CallVolume', sql.Float, row.call.volume);
      rowReq.input('CallIV', sql.Float, row.call.iv);
      rowReq.input('CallLTP', sql.Float, row.call.ltp);
      rowReq.input('CallChange', sql.Float, row.call.change);
      rowReq.input('CallBidQty', sql.Float, row.call.bidQty);
      rowReq.input('CallBid', sql.Float, row.call.bid);
      rowReq.input('CallAsk', sql.Float, row.call.ask);
      rowReq.input('CallAskQty', sql.Float, row.call.askQty);
      rowReq.input('PutBidQty', sql.Float, row.put.bidQty);
      rowReq.input('PutBid', sql.Float, row.put.bid);
      rowReq.input('PutAsk', sql.Float, row.put.ask);
      rowReq.input('PutAskQty', sql.Float, row.put.askQty);
      rowReq.input('PutChange', sql.Float, row.put.change);
      rowReq.input('PutLTP', sql.Float, row.put.ltp);
      rowReq.input('PutIV', sql.Float, row.put.iv);
      rowReq.input('PutVolume', sql.Float, row.put.volume);
      rowReq.input('PutOIChange', sql.Float, row.put.oiChange);
      rowReq.input('PutOI', sql.Float, row.put.oi);

      await rowReq.query(`
        INSERT INTO dbo.OptionChainRows (
          SnapshotId, Strike,
          CallOI, CallOIChange, CallVolume, CallIV, CallLTP, CallChange, CallBidQty, CallBid, CallAsk, CallAskQty,
          PutBidQty, PutBid, PutAsk, PutAskQty, PutChange, PutLTP, PutIV, PutVolume, PutOIChange, PutOI
        )
        VALUES (
          @SnapshotId, @Strike,
          @CallOI, @CallOIChange, @CallVolume, @CallIV, @CallLTP, @CallChange, @CallBidQty, @CallBid, @CallAsk, @CallAskQty,
          @PutBidQty, @PutBid, @PutAsk, @PutAskQty, @PutChange, @PutLTP, @PutIV, @PutVolume, @PutOIChange, @PutOI
        );
      `);
    }

    await tx.commit();
    const evalResult = await evaluateOpenSignalsForExpiry(expiryType).catch(() => ({ evaluated: 0, closed: 0 }));
    res.json({ ok: true, snapshotId, insertedRows: normalizedRows.length, signalEvaluation: evalResult });
  } catch (error) {
    await tx.rollback();
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/signals/log', async (req, res) => {
  const {
    expiryType = 'UNKNOWN',
    expiryDate = null,
    isMonthly = null,
    signal,
    spotPrice = null,
    snapshotCount = null,
    dataAgeMinutes = null,
    source = 'dashboard',
    marketRegime = null,
    flowBias = null,
    ivBucket = null,
    adaptiveBucket = null,
    adaptiveMultiplier = null,
    indiaVix = null,
  } = req.body || {};

  if (!isTradeSignal(signal)) {
    return res.status(400).json({ ok: false, error: 'A BUY_CE or BUY_PE signal payload is required.' });
  }

  const normalizedExpiry = normalizeExpiryTag(expiryType);
  const fingerprint = buildSignalFingerprint(normalizedExpiry, signal);
  const resolvedExpiryDate = toIsoDate(signal?.expiryDate || expiryDate);
  const resolvedDaysToExpiry = Number.isFinite(Number(signal?.daysToExpiry))
    ? Number(signal.daysToExpiry)
    : calculateDaysToExpiry(resolvedExpiryDate);
  const resolvedIsMonthly = signal?.isMonthly != null
    ? Number(signal.isMonthly)
    : (isMonthly != null ? Number(isMonthly) : null);
  const resolvedDteBucket = expiryBucket(resolvedDaysToExpiry);
  const pool = await getPool();

  try {
    const checkReq = pool.request();
    checkReq.input('ExpiryType', sql.NVarChar(40), normalizedExpiry);
    checkReq.input('SignalType', sql.NVarChar(10), String(signal.signal));
    checkReq.input('Strike', sql.Decimal(18, 2), num(signal.strike));
    checkReq.input('EntryPrice', sql.Float, num(signal.entryPrice));
    checkReq.input('Stoploss', sql.Float, num(signal.stoploss));
    checkReq.input('Target1', sql.Float, num(signal.target1));
    checkReq.input('Target2', sql.Float, num(signal.target2));
    checkReq.input('Target3', sql.Float, num(signal.target3));
    checkReq.input('Fingerprint', sql.NVarChar(200), fingerprint);
    checkReq.input('ExpiryDate', sql.NVarChar(10), resolvedExpiryDate);
    const existing = await checkReq.query(`
      SELECT TOP 1 SignalId
      FROM dbo.OptionTradeSignals
      WHERE Status = 'OPEN'
        AND ExpiryType = @ExpiryType
        AND SignalType = @SignalType
        AND Strike = @Strike
        AND ABS(EntryPrice - @EntryPrice) <= 0.01
        AND ABS(Stoploss - @Stoploss) <= 0.01
        AND ABS(Target1 - @Target1) <= 0.01
        AND ABS(Target2 - @Target2) <= 0.01
        AND ABS(ISNULL(Target3, 0) - ISNULL(@Target3, 0)) <= 0.01
        AND (@ExpiryDate IS NULL OR ISNULL(ExpiryDate, '') = @ExpiryDate)
        AND SignalFingerprint = @Fingerprint
        AND SignalTime >= DATEADD(MINUTE, -120, CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time')))
      ORDER BY SignalId DESC;
    `);

    if (existing.recordset.length > 0) {
      return res.json({ ok: true, skipped: true, signalId: existing.recordset[0].SignalId });
    }

    const insReq = pool.request();
    insReq.input('ExpiryType', sql.NVarChar(40), normalizedExpiry);
    insReq.input('SignalType', sql.NVarChar(10), String(signal.signal));
    insReq.input('Strike', sql.Decimal(18, 2), num(signal.strike));
    insReq.input('EntryPrice', sql.Float, num(signal.entryPrice));
    insReq.input('Stoploss', sql.Float, num(signal.stoploss));
    insReq.input('Target1', sql.Float, num(signal.target1));
    insReq.input('Target2', sql.Float, num(signal.target2));
    insReq.input('Target3', sql.Float, num(signal.target3));
    insReq.input('Confidence', sql.Int, Number.isFinite(Number(signal.confidence)) ? Number(signal.confidence) : null);
    insReq.input('Strength', sql.NVarChar(40), signal.strength ? String(signal.strength) : null);
    insReq.input('SpotPrice', sql.Float, Number.isFinite(Number(spotPrice)) ? Number(spotPrice) : null);
    insReq.input('SnapshotCount', sql.Int, Number.isFinite(Number(snapshotCount)) ? Number(snapshotCount) : null);
    insReq.input('DataAgeMinutes', sql.Float, Number.isFinite(Number(dataAgeMinutes)) ? Number(dataAgeMinutes) : null);
    insReq.input('SignalFingerprint', sql.NVarChar(200), fingerprint);
    insReq.input('Source', sql.NVarChar(40), String(source || 'dashboard'));
    const resolvedMarketRegime = signal?.marketRegime || marketRegime || null;
    const resolvedRegime = signal?.gammaRegime || signal?.regime || resolvedMarketRegime || null;
    const resolvedFlowBias = signal?.flowBias || flowBias || null;
    const resolvedIvBucket = signal?.ivBucket || ivBucket || null;
    const signalAdaptiveMultiplier = Number.isFinite(Number(signal?.adaptiveMultiplier)) ? Number(signal.adaptiveMultiplier) : null;
    const normalizedAdaptiveMultiplier = signalAdaptiveMultiplier ?? (Number.isFinite(Number(adaptiveMultiplier)) ? Number(adaptiveMultiplier) : null);
    const resolvedAdaptiveBucket = signal?.adaptiveBucket
      ? normalizeAdaptiveBucket(signal.adaptiveBucket)
      : adaptiveBucket
      ? normalizeAdaptiveBucket(adaptiveBucket)
      : (normalizedAdaptiveMultiplier == null ? null : deriveAdaptiveBucket(normalizedAdaptiveMultiplier));
    const resolvedIndiaVixRaw = signal?.indiaVixUsed ?? indiaVix;
    const normalizedIndiaVix = Number.isFinite(Number(resolvedIndiaVixRaw)) ? Number(resolvedIndiaVixRaw) : null;
    insReq.input('MarketRegime', sql.NVarChar(60), resolvedMarketRegime ? normalizeMarketRegime(resolvedMarketRegime) : null);
    insReq.input('Regime', sql.NVarChar(60), resolvedRegime ? String(resolvedRegime) : null);
    insReq.input('FlowBias', sql.NVarChar(20), resolvedFlowBias ? normalizeFlowBias(resolvedFlowBias) : null);
    insReq.input('IVBucket', sql.NVarChar(20), resolvedIvBucket ? normalizeIvBucket(resolvedIvBucket) : null);
    insReq.input('AdaptiveBucket', sql.NVarChar(20), resolvedAdaptiveBucket);
    insReq.input('AdaptiveMultiplier', sql.Float, normalizedAdaptiveMultiplier);
    insReq.input('IndiaVix', sql.Float, normalizedIndiaVix);
    insReq.input('VixRegime', sql.NVarChar(20), normalizedIndiaVix == null ? null : classifyVixRegime(normalizedIndiaVix));
    insReq.input('WinProbability', sql.Float, Number.isFinite(Number(signal?.winProbability)) ? Number(signal.winProbability) : null);
    insReq.input('Probability', sql.Float, Number.isFinite(Number(signal?.probability)) ? Number(signal.probability) : (Number.isFinite(Number(signal?.winProbability)) ? Number(signal.winProbability) : null));
    insReq.input('LossProbability', sql.Float, Number.isFinite(Number(signal?.lossProbability)) ? Number(signal.lossProbability) : null);
    insReq.input('ExpectedValue', sql.Float, Number.isFinite(Number(signal?.expectedValue)) ? Number(signal.expectedValue) : null);
    insReq.input('RiskRewardRatio', sql.Float, Number.isFinite(Number(signal?.riskRewardRatio)) ? Number(signal.riskRewardRatio) : null);
    insReq.input('KellyFraction', sql.Float, Number.isFinite(Number(signal?.kellyFraction)) ? Number(signal.kellyFraction) : null);
    insReq.input('EffectiveRiskPercent', sql.Float, Number.isFinite(Number(signal?.effectiveRiskPercent)) ? Number(signal.effectiveRiskPercent) : null);
    insReq.input('AllocatedCapital', sql.Float, Number.isFinite(Number(signal?.allocatedCapital)) ? Number(signal.allocatedCapital) : null);
    insReq.input('RollingSharpe', sql.Float, Number.isFinite(Number(signal?.rollingSharpe)) ? Number(signal.rollingSharpe) : null);
    insReq.input('Delta', sql.Float, Number.isFinite(Number(signal?.delta)) ? Number(signal.delta) : null);
    insReq.input('NotionalExposure', sql.Float, Number.isFinite(Number(signal?.notionalExposure)) ? Number(signal.notionalExposure) : null);
    insReq.input('GammaAdjusted', sql.Float, Number.isFinite(Number(signal?.gammaAdjusted)) ? Number(signal.gammaAdjusted) : null);
    insReq.input('ExpiryDate', sql.NVarChar(10), resolvedExpiryDate);
    insReq.input('DaysToExpiry', sql.Int, Number.isFinite(Number(resolvedDaysToExpiry)) ? Number(resolvedDaysToExpiry) : null);
    insReq.input('IsMonthly', sql.Bit, resolvedIsMonthly == null ? null : !!resolvedIsMonthly);
    insReq.input('DteBucket', sql.NVarChar(20), resolvedDteBucket);

    const inserted = await insReq.query(`
      INSERT INTO dbo.OptionTradeSignals (
        ExpiryType, SignalType, Strike, EntryPrice, Stoploss, Target1, Target2, Target3,
        Confidence, Strength, SpotPrice, SnapshotCount, DataAgeMinutes, SignalFingerprint, Source,
        MarketRegime, Regime, FlowBias, IVBucket, AdaptiveBucket, AdaptiveMultiplier, IndiaVix, VixRegime,
        WinProbability, Probability, LossProbability, ExpectedValue, RiskRewardRatio, KellyFraction, EffectiveRiskPercent, AllocatedCapital,
        RollingSharpe, [Delta], NotionalExposure, GammaAdjusted, ExpiryDate, DaysToExpiry, IsMonthly, DteBucket
      )
      OUTPUT INSERTED.SignalId
      VALUES (
        @ExpiryType, @SignalType, @Strike, @EntryPrice, @Stoploss, @Target1, @Target2, @Target3,
        @Confidence, @Strength, @SpotPrice, @SnapshotCount, @DataAgeMinutes, @SignalFingerprint, @Source,
        @MarketRegime, @Regime, @FlowBias, @IVBucket, @AdaptiveBucket, @AdaptiveMultiplier, @IndiaVix, @VixRegime,
        @WinProbability, @Probability, @LossProbability, @ExpectedValue, @RiskRewardRatio, @KellyFraction, @EffectiveRiskPercent, @AllocatedCapital,
        @RollingSharpe, @Delta, @NotionalExposure, @GammaAdjusted, @ExpiryDate, @DaysToExpiry, @IsMonthly, @DteBucket
      );
    `);

    res.json({ ok: true, skipped: false, signalId: inserted.recordset[0].SignalId });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/signals/decision-log', async (req, res) => {
  const {
    expiryType = 'UNKNOWN',
    expiryDate = null,
    isMonthly = null,
    signal = null,
    spotPrice = null,
    snapshotCount = null,
    dataAgeMinutes = null,
    source = 'dashboard',
    marketRegime = null,
    flowBias = null,
    ivBucket = null,
    adaptiveBucket = null,
    adaptiveMultiplier = null,
    indiaVix = null,
    daysToExpiry = null,
    fingerprint = null,
  } = req.body || {};

  const signalType = String(signal?.signal || 'NO_TRADE').toUpperCase();
  const normalizedExpiry = normalizeExpiryTag(expiryType);
  const resolvedExpiryDate = toIsoDate(signal?.expiryDate || expiryDate);
  const resolvedIsMonthly = signal?.isMonthly != null
    ? Number(signal.isMonthly)
    : (isMonthly != null ? Number(isMonthly) : null);
  const normalizedIndiaVix = Number.isFinite(Number(indiaVix)) ? Number(indiaVix) : null;

  try {
    const pool = await getPool();
    const reqDb = pool.request();
    reqDb.input('ExpiryType', sql.NVarChar(40), normalizedExpiry);
    reqDb.input('SignalType', sql.NVarChar(20), signalType);
    reqDb.input('Confidence', sql.Float, Number.isFinite(Number(signal?.confidence)) ? Number(signal.confidence) : null);
    reqDb.input('Reason', sql.NVarChar(500), signal?.reason ? String(signal.reason).slice(0, 500) : null);
    reqDb.input('Suggestion', sql.NVarChar(500), signal?.suggestion ? String(signal.suggestion).slice(0, 500) : null);
    reqDb.input('SpotPrice', sql.Float, Number.isFinite(Number(spotPrice)) ? Number(spotPrice) : null);
    reqDb.input('SnapshotCount', sql.Int, Number.isFinite(Number(snapshotCount)) ? Number(snapshotCount) : null);
    reqDb.input('DataAgeMinutes', sql.Float, Number.isFinite(Number(dataAgeMinutes)) ? Number(dataAgeMinutes) : null);
    reqDb.input('Source', sql.NVarChar(40), String(source || 'dashboard'));
    reqDb.input('MarketRegime', sql.NVarChar(60), marketRegime ? normalizeMarketRegime(marketRegime) : null);
    reqDb.input('FlowBias', sql.NVarChar(20), flowBias ? normalizeFlowBias(flowBias) : null);
    reqDb.input('IVBucket', sql.NVarChar(20), ivBucket ? normalizeIvBucket(ivBucket) : null);
    reqDb.input('AdaptiveBucket', sql.NVarChar(20), adaptiveBucket ? normalizeAdaptiveBucket(adaptiveBucket) : null);
    reqDb.input('AdaptiveMultiplier', sql.Float, Number.isFinite(Number(adaptiveMultiplier)) ? Number(adaptiveMultiplier) : null);
    reqDb.input('TriggerMode', sql.NVarChar(40), signal?.triggerMode ? String(signal.triggerMode) : null);
    reqDb.input('StructuralBias', sql.NVarChar(20), signal?.structuralBias ? String(signal.structuralBias) : null);
    reqDb.input('InstitutionalBias', sql.NVarChar(20), signal?.institutionalBias ? String(signal.institutionalBias) : null);
    reqDb.input('NetFlow', sql.Float, Number.isFinite(Number(signal?.netFlow)) ? Number(signal.netFlow) : null);
    reqDb.input('DaysToExpiry', sql.Int, Number.isFinite(Number(daysToExpiry)) ? Number(daysToExpiry) : null);
    reqDb.input('IndiaVix', sql.Float, normalizedIndiaVix);
    reqDb.input('VixRegime', sql.NVarChar(20), normalizedIndiaVix == null ? null : classifyVixRegime(normalizedIndiaVix));
    reqDb.input('ExpiryDate', sql.NVarChar(10), resolvedExpiryDate);
    reqDb.input('IsMonthly', sql.Bit, resolvedIsMonthly == null ? null : !!resolvedIsMonthly);
    reqDb.input('Fingerprint', sql.NVarChar(220), fingerprint ? String(fingerprint).slice(0, 220) : null);
    reqDb.input('PayloadJson', sql.NVarChar(sql.MAX), signal ? JSON.stringify(signal) : null);
    const result = await reqDb.query(`
      INSERT INTO dbo.OptionSignalDecisions (
        ExpiryType, SignalType, Confidence, Reason, Suggestion, SpotPrice, SnapshotCount, DataAgeMinutes,
        MarketRegime, FlowBias, IVBucket, AdaptiveBucket, AdaptiveMultiplier,
        TriggerMode, StructuralBias, InstitutionalBias, NetFlow, DaysToExpiry,
        IndiaVix, VixRegime, ExpiryDate, IsMonthly, Fingerprint, PayloadJson
      )
      OUTPUT INSERTED.DecisionId
      VALUES (
        @ExpiryType, @SignalType, @Confidence, @Reason, @Suggestion, @SpotPrice, @SnapshotCount, @DataAgeMinutes,
        @MarketRegime, @FlowBias, @IVBucket, @AdaptiveBucket, @AdaptiveMultiplier,
        @TriggerMode, @StructuralBias, @InstitutionalBias, @NetFlow, @DaysToExpiry,
        @IndiaVix, @VixRegime, @ExpiryDate, @IsMonthly, @Fingerprint, @PayloadJson
      );
    `);

    try {
      const diagReq = pool.request();
      diagReq.input('SpotPrice', sql.Float, Number.isFinite(Number(spotPrice)) ? Number(spotPrice) : null);
      diagReq.input('MarketRegime', sql.NVarChar(60), marketRegime ? normalizeMarketRegime(marketRegime) : null);
      diagReq.input('StructuralMoveScore', sql.Float, Number.isFinite(Number(signal?.structuralMoveScore)) ? Number(signal.structuralMoveScore) : null);
      diagReq.input('GammaPressureScore', sql.Float, Number.isFinite(Number(signal?.gammaPressureScore)) ? Number(signal.gammaPressureScore) : null);
      diagReq.input(
        'DriftPressure',
        sql.Float,
        Number.isFinite(Number(signal?.driftPressure))
          ? Number(signal.driftPressure)
          : (Number.isFinite(Number(signal?.structuralAcceleration)) ? Number(signal.structuralAcceleration) : null)
      );
      diagReq.input('WinProbability', sql.Float, Number.isFinite(Number(signal?.winProbability)) ? Number(signal.winProbability) : null);
      diagReq.input('ExpectedValue', sql.Float, Number.isFinite(Number(signal?.expectedValue)) ? Number(signal.expectedValue) : null);
      diagReq.input('SignalGenerated', sql.NVarChar(20), signalType);
      diagReq.input('RejectReason', sql.NVarChar(500), signal?.reason ? String(signal.reason).slice(0, 500) : null);
      diagReq.input(
        'AvgRange10d',
        sql.Float,
        Number.isFinite(Number(signal?.avgRange10d))
          ? Number(signal.avgRange10d)
          : (Number.isFinite(Number(signal?.dayRegime?.avgRange10d)) ? Number(signal.dayRegime.avgRange10d) : null)
      );
      diagReq.input(
        'AvgMove10d',
        sql.Float,
        Number.isFinite(Number(signal?.avgMove10d))
          ? Number(signal.avgMove10d)
          : (Number.isFinite(Number(signal?.dayRegime?.avgMove10d)) ? Number(signal.dayRegime.avgMove10d) : null)
      );
      diagReq.input('DataAgeMinutes', sql.Float, Number.isFinite(Number(dataAgeMinutes)) ? Number(dataAgeMinutes) : null);
      diagReq.input('SnapshotCount', sql.Int, Number.isFinite(Number(snapshotCount)) ? Number(snapshotCount) : null);
      await diagReq.query(`
        INSERT INTO dbo.EngineDiagnostics (
          SpotPrice, MarketRegime, StructuralMoveScore, GammaPressureScore, DriftPressure,
          WinProbability, ExpectedValue, SignalGenerated, RejectReason, AvgRange10d,
          AvgMove10d, DataAgeMinutes, SnapshotCount
        )
        VALUES (
          @SpotPrice, @MarketRegime, @StructuralMoveScore, @GammaPressureScore, @DriftPressure,
          @WinProbability, @ExpectedValue, @SignalGenerated, @RejectReason, @AvgRange10d,
          @AvgMove10d, @DataAgeMinutes, @SnapshotCount
        );
      `);
    } catch (diagError) {
      console.error('Engine diagnostics logging failed:', diagError);
    }

    return res.json({ ok: true, decisionId: result.recordset?.[0]?.DecisionId || null });
  } catch (error) {
    return res.status(500).json({ ok: false, error: error.message });
  }
});

app.get('/api/signals/decision-log', async (req, res) => {
  const days = Math.min(Math.max(Number(req.query.days || 2), 1), 3650);
  const limit = Math.min(Math.max(Number(req.query.limit || 500), 1), 5000);
  const expiryTypeRaw = String(req.query.expiryType || '').trim();
  const expiryType = expiryTypeRaw ? normalizeExpiryTag(expiryTypeRaw) : null;
  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('Days', sql.Int, days);
    request.input('LimitRows', sql.Int, limit);
    request.input('ExpiryType', sql.NVarChar(40), expiryType);
    const result = await request.query(`
      SELECT TOP (@LimitRows)
        DecisionId, DecisionTime, ExpiryType, SignalType, Confidence, Reason, Suggestion,
        SpotPrice, SnapshotCount, DataAgeMinutes, MarketRegime, FlowBias, IVBucket,
        AdaptiveBucket, AdaptiveMultiplier, TriggerMode, StructuralBias, InstitutionalBias,
        NetFlow, DaysToExpiry, IndiaVix, VixRegime, ExpiryDate, IsMonthly, Fingerprint
      FROM dbo.OptionSignalDecisions
      WHERE DecisionTime >= DATEADD(DAY, -@Days, CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time')))
        AND (@ExpiryType IS NULL OR ExpiryType = @ExpiryType)
      ORDER BY DecisionTime DESC, DecisionId DESC;
    `);
    return res.json({ ok: true, lookbackDays: days, rows: result.recordset || [] });
  } catch (error) {
    return res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/signals/evaluate-open', async (req, res) => {
  const { expiryType } = req.body || {};
  if (!expiryType) return res.status(400).json({ ok: false, error: 'expiryType is required' });

  try {
    const out = await evaluateOpenSignalsForExpiry(expiryType);
    res.json({ ok: true, ...out });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.get('/api/signals/stats', async (req, res) => {
  const days = Math.min(Math.max(Number(req.query.days || 30), 1), 3650);
  try {
    const pool = await getPool();
    const reqClosed = pool.request();
    reqClosed.input('Days', sql.Int, days);
    const closed = await reqClosed.query(`
      SELECT SignalType, PnlPoints, RMultiple, WinProbability, CloseReason, ClosedAt
      FROM dbo.OptionTradeSignals
      WHERE Status = 'CLOSED'
        AND ClosedAt >= DATEADD(DAY, -@Days, CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time')));
    `);

    const reqOpen = pool.request();
    const open = await reqOpen.query(`
      SELECT COUNT(*) AS c
      FROM dbo.OptionTradeSignals
      WHERE Status = 'OPEN';
    `);

    const allRows = closed.recordset || [];
    const rollingSharpe = computeRollingSharpeFromRows(allRows, 30);
    const byType = {};
    ['BUY_CE', 'BUY_PE'].forEach((type) => {
      byType[type] = computeSignalStats(allRows.filter((r) => String(r.SignalType) === type));
    });

    res.json({
      ok: true,
      lookbackDays: days,
      openSignals: Number(open.recordset?.[0]?.c || 0),
      rollingSharpe,
      overall: computeSignalStats(allRows),
      bySignalType: byType,
    });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.get('/api/signals/adaptive-profile', async (req, res) => {
  const days = Math.min(Math.max(Number(req.query.days || 90), 7), 3650);
  const mode = String(req.query.mode || 'active').trim().toLowerCase();
  const useLive = mode === 'live';
  try {
    const pool = await getPool();
    const currentState = await getLearningState(pool);
    const activeProfile = parseJsonSafe(currentState?.ActiveProfileJson, null);
    const activeModel = parseJsonSafe(currentState?.ActiveModelJson, null);

    let resolvedProfile = activeProfile;
    let resolvedModel = activeModel;
    let rows = [];
    let source = 'active';

    if (!currentState?.IsActive || !activeProfile || !activeModel || useLive) {
      const request = pool.request();
      request.input('Days', sql.Int, days);
      const result = await request.query(`
        SELECT
          SignalType, PnlPoints, CloseReason, ClosedAt, Confidence, Strength,
          ISNULL(DteBucket, 'UNKNOWN') AS DteBucket,
          ISNULL(MarketRegime, 'UNKNOWN') AS MarketRegime,
          ISNULL(FlowBias, 'UNKNOWN') AS FlowBias,
          ISNULL(IVBucket, 'UNKNOWN') AS IVBucket
        FROM dbo.OptionTradeSignals
        WHERE Status = 'CLOSED'
          AND ClosedAt >= DATEADD(DAY, -@Days, CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time')));
      `);

      rows = result.recordset || [];
      resolvedProfile = {
        ALL: createAdaptiveProfile(rows),
        BUY_CE: createAdaptiveProfile(rows.filter((r) => String(r.SignalType) === 'BUY_CE')),
        BUY_PE: createAdaptiveProfile(rows.filter((r) => String(r.SignalType) === 'BUY_PE')),
      };
      resolvedModel = buildModelLearning(rows);
      source = useLive ? 'live' : 'fallback_live';
    }

    res.json({
      ok: true,
      lookbackDays: days,
      closedSignals: rows.length || null,
      source,
      isActiveState: !!currentState?.IsActive,
      lastPromotedAt: currentState?.LastPromotedAt || null,
      lastRollbackAt: currentState?.LastRollbackAt || null,
      profile: { ...(resolvedProfile || {}), MODEL: resolvedModel || { enabled: false, reason: 'No model profile available' } },
    });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.get('/api/signals/learning-state', async (req, res) => {
  const runs = Math.min(Math.max(Number(req.query.runs || 20), 1), 200);
  try {
    const pool = await getPool();
    const state = await getLearningState(pool);
    const runsReq = pool.request();
    runsReq.input('LimitRows', sql.Int, runs);
    const runRows = await runsReq.query(`
      SELECT TOP (@LimitRows)
        RunId, RunAt, RunTrigger, Status, Action,
        SampleSize, TrainSize, TestSize, GatePassed, UpliftExpectancy,
        RecentExpectancy, RecentWinRate, Notes
      FROM dbo.LearningAutoRuns
      ORDER BY RunId DESC;
    `);

    const activeProfile = parseJsonSafe(state?.ActiveProfileJson, null);
    const activeModel = parseJsonSafe(state?.ActiveModelJson, null);
    res.json({
      ok: true,
      state: {
        isActive: !!state?.IsActive,
        baselineExpectancy: state?.BaselineExpectancy ?? null,
        baselineWinRate: state?.BaselineWinRate ?? null,
        modelThreshold: state?.ModelThreshold ?? null,
        lastPromotedAt: state?.LastPromotedAt || null,
        lastRollbackAt: state?.LastRollbackAt || null,
        updatedAt: state?.UpdatedAt || null,
      },
      active: {
        profile: activeProfile,
        model: activeModel,
      },
      runs: runRows.recordset || [],
    });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/signals/learning/run-now', async (_req, res) => {
  try {
    const result = await runAutoLearningCycle({ trigger: 'MANUAL', force: true });
    res.json({ ok: true, ...result });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.get('/api/signals/risk-state', async (_req, res) => {
  try {
    const state = await getDailyRiskState();
    res.json({ ok: true, ...state });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.get('/api/signals/export-csv', async (req, res) => {
  const days = Math.min(Math.max(Number(req.query.days || 30), 1), 3650);
  const expiryTypeRaw = String(req.query.expiryType || '').trim();
  const statusRaw = String(req.query.status || '').trim().toUpperCase();
  const allowedStatus = new Set(['OPEN', 'CLOSED']);
  const status = allowedStatus.has(statusRaw) ? statusRaw : null;
  const expiryType = expiryTypeRaw ? normalizeExpiryTag(expiryTypeRaw) : null;

  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('Days', sql.Int, days);
    request.input('ExpiryType', sql.NVarChar(40), expiryType);
    request.input('Status', sql.NVarChar(20), status);

    const result = await request.query(`
      SELECT
        SignalId, SignalTime, ExpiryDate, DaysToExpiry, IsMonthly, DteBucket, ExpiryType, SignalType, Strike, EntryPrice, Stoploss, Target1, Target2, Target3,
        Confidence, Strength, SpotPrice, SnapshotCount, DataAgeMinutes, SignalFingerprint,
        Status, CloseReason, ExitPrice, PnlPoints, RMultiple, LastEvaluatedAt, ClosedAt, Source,
        MarketRegime, Regime, FlowBias, IVBucket, AdaptiveBucket, AdaptiveMultiplier, IndiaVix, VixRegime,
        WinProbability, Probability, LossProbability, ExpectedValue, RiskRewardRatio, KellyFraction, EffectiveRiskPercent, AllocatedCapital,
        RollingSharpe, [Delta], NotionalExposure, GammaAdjusted
      FROM dbo.OptionTradeSignals
      WHERE SignalTime >= DATEADD(DAY, -@Days, CONVERT(datetime2, (SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'India Standard Time')))
        AND (@ExpiryType IS NULL OR ExpiryType = @ExpiryType)
        AND (@Status IS NULL OR Status = @Status)
      ORDER BY SignalTime DESC, SignalId DESC;
    `);

    const headers = [
      'SignalId', 'SignalTime', 'ExpiryDate', 'DaysToExpiry', 'IsMonthly', 'DteBucket', 'ExpiryType', 'SignalType', 'Strike', 'EntryPrice', 'Stoploss', 'Target1', 'Target2', 'Target3',
      'Confidence', 'Strength', 'SpotPrice', 'SnapshotCount', 'DataAgeMinutes', 'SignalFingerprint',
      'Status', 'CloseReason', 'ExitPrice', 'PnlPoints', 'RMultiple', 'LastEvaluatedAt', 'ClosedAt', 'Source',
      'MarketRegime', 'Regime', 'FlowBias', 'IVBucket', 'AdaptiveBucket', 'AdaptiveMultiplier', 'IndiaVix', 'VixRegime',
      'WinProbability', 'Probability', 'LossProbability', 'ExpectedValue', 'RiskRewardRatio', 'KellyFraction', 'EffectiveRiskPercent', 'AllocatedCapital',
      'RollingSharpe', 'Delta', 'NotionalExposure', 'GammaAdjusted',
    ];

    const lines = [headers.join(',')];
    for (const row of result.recordset) {
      lines.push(headers.map((h) => csvCell(row[h])).join(','));
    }
    const csv = `${lines.join('\r\n')}\r\n`;
    const stamp = new Date().toISOString().slice(0, 10);
    const fileName = `option-signals-${stamp}.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename=\"${fileName}\"`);
    res.send(csv);
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.get('/api/expiry', async (_req, res) => {
  try {
    const pool = await getPool();
    const today = toIsoDate(new Date());
    const request = pool.request();
    request.input('Today', sql.NVarChar(10), today);
    const result = await request.query(`
      SELECT ExpiryDate, IsMonthly, AutoSlot, Notes, CreatedAt
      FROM dbo.ExpiryCalendar
      WHERE ExpiryDate >= @Today
      ORDER BY ExpiryDate ASC;
    `);
    return res.json({ ok: true, rows: result.recordset || [] });
  } catch (error) {
    return res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/expiry', async (req, res) => {
  const expiryDate = toIsoDate(req.body?.expiryDate);
  const isMonthly = Number(req.body?.isMonthly ? 1 : 0);
  const autoSlot = normalizeAutoSlot(req.body?.autoSlot);
  const notes = req.body?.notes == null ? null : String(req.body.notes).slice(0, 500);
  if (!expiryDate) return res.status(400).json({ ok: false, error: 'Invalid expiryDate. Use YYYY-MM-DD.' });
  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('ExpiryDate', sql.NVarChar(10), expiryDate);
    request.input('IsMonthly', sql.Bit, !!isMonthly);
    request.input('AutoSlot', sql.NVarChar(20), autoSlot);
    request.input('Notes', sql.NVarChar(500), notes);
    const result = await request.query(`
      IF @AutoSlot IS NOT NULL
      BEGIN
        UPDATE dbo.ExpiryCalendar
        SET AutoSlot = NULL
        WHERE AutoSlot = @AutoSlot
          AND ExpiryDate <> @ExpiryDate;
      END;

      MERGE dbo.ExpiryCalendar AS target
      USING (SELECT @ExpiryDate AS ExpiryDate, @IsMonthly AS IsMonthly, @AutoSlot AS AutoSlot, @Notes AS Notes) AS source
      ON target.ExpiryDate = source.ExpiryDate
      WHEN MATCHED THEN
        UPDATE SET IsMonthly = source.IsMonthly, AutoSlot = source.AutoSlot, Notes = source.Notes
      WHEN NOT MATCHED THEN
        INSERT (ExpiryDate, IsMonthly, AutoSlot, Notes)
        VALUES (source.ExpiryDate, source.IsMonthly, source.AutoSlot, source.Notes)
      OUTPUT $action AS Action, inserted.ExpiryDate, inserted.IsMonthly, inserted.AutoSlot, inserted.Notes, inserted.CreatedAt;
    `);
    return res.json({ ok: true, row: result.recordset?.[0] || null });
  } catch (error) {
    return res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/expiry/bulk', async (req, res) => {
  const startDate = toIsoDate(req.body?.startDate || new Date());
  const monthsForward = Math.max(1, Math.min(6, Number(req.body?.monthsForward || 2)));
  try {
    const generated = generateThursdays(startDate, monthsForward);
    const pool = await getPool();
    const inserted = [];
    for (const row of generated) {
      const request = pool.request();
      request.input('ExpiryDate', sql.NVarChar(10), row.expiryDate);
      request.input('IsMonthly', sql.Bit, !!row.isMonthly);
      const out = await request.query(`
        MERGE dbo.ExpiryCalendar AS target
        USING (SELECT @ExpiryDate AS ExpiryDate, @IsMonthly AS IsMonthly) AS source
        ON target.ExpiryDate = source.ExpiryDate
        WHEN NOT MATCHED THEN
          INSERT (ExpiryDate, IsMonthly)
          VALUES (source.ExpiryDate, source.IsMonthly)
        OUTPUT $action AS Action, inserted.ExpiryDate, inserted.IsMonthly;
      `);
      const action = String(out.recordset?.[0]?.Action || '').toUpperCase();
      if (action === 'INSERT') inserted.push(out.recordset[0]);
    }
    return res.json({ ok: true, startDate, monthsForward, generatedCount: generated.length, inserted });
  } catch (error) {
    return res.status(500).json({ ok: false, error: error.message });
  }
});

app.delete('/api/expiry/:date(\\d{4}-\\d{2}-\\d{2})', async (req, res) => {
  const expiryDate = toIsoDate(req.params.date);
  if (!expiryDate) return res.status(400).json({ ok: false, error: 'Invalid expiry date. Use YYYY-MM-DD.' });
  try {
    const pool = await getPool();
    const checkReq = pool.request();
    checkReq.input('ExpiryDate', sql.NVarChar(10), expiryDate);
    const check = await checkReq.query(`
      SELECT COUNT(*) AS c
      FROM dbo.OptionTradeSignals
      WHERE Status = 'OPEN'
        AND ExpiryDate = @ExpiryDate;
    `);
    const openTrades = Number(check.recordset?.[0]?.c || 0);
    if (openTrades > 0) {
      return res.status(409).json({ ok: false, error: `Cannot delete ${expiryDate}. ${openTrades} open trade(s) exist.` });
    }
    const delReq = pool.request();
    delReq.input('ExpiryDate', sql.NVarChar(10), expiryDate);
    await delReq.query(`DELETE FROM dbo.ExpiryCalendar WHERE ExpiryDate = @ExpiryDate;`);
    return res.json({ ok: true, deleted: expiryDate });
  } catch (error) {
    return res.status(500).json({ ok: false, error: error.message });
  }
});

app.get('/api/expiry/coverage', async (req, res) => {
  const minForwardDays = Math.max(1, Number(req.query.minForwardDays || 45));
  try {
    const status = await checkExpiryCoverage(minForwardDays);
    return res.json({ ok: true, ...status });
  } catch (error) {
    return res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/market/vix/fetch', async (_req, res) => {
  try {
    let payload = null;
    let sourceUsed = null;
    try {
      payload = await fetchIndiaVixFromNse();
      sourceUsed = 'NSE';
    } catch (_e) {}
    if (!payload) {
      payload = await fetchIndiaVixFromMoneycontrol();
      sourceUsed = 'MONEYCONTROL';
    }
    if (!payload || !Number.isFinite(Number(payload.vixValue))) {
      return res.status(502).json({ ok: false, error: 'Unable to fetch India VIX from NSE/Moneycontrol' });
    }
    const saved = await saveIndiaVixSnapshot(payload);
    return res.json({ ok: true, source: sourceUsed, row: saved });
  } catch (error) {
    return res.status(500).json({ ok: false, error: error.message });
  }
});

app.get('/api/market/vix/latest', async (_req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT TOP 1 VixId, Source, VixValue, ChangeValue, ChangePct, VixRegime, MarketTime, FetchedAt
      FROM dbo.MarketVixSnapshots
      ORDER BY FetchedAt DESC, VixId DESC;
    `);
    return res.json({ ok: true, row: result.recordset?.[0] || null });
  } catch (error) {
    return res.status(500).json({ ok: false, error: error.message });
  }
});

app.get('/api/market/vix/history', async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit || 200), 1), 5000);
  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('LimitRows', sql.Int, limit);
    const result = await request.query(`
      SELECT TOP (@LimitRows) VixId, Source, VixValue, ChangeValue, ChangePct, VixRegime, MarketTime, FetchedAt
      FROM dbo.MarketVixSnapshots
      ORDER BY FetchedAt DESC, VixId DESC;
    `);
    return res.json({ ok: true, rows: result.recordset || [] });
  } catch (error) {
    return res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/alerts/send-signal-email', async (req, res) => {
  const emailEnabled = (process.env.ALERT_EMAIL_ENABLED || 'true').toLowerCase() !== 'false';
  if (!emailEnabled) {
    return res.status(503).json({ ok: false, error: 'Email alerts are disabled (ALERT_EMAIL_ENABLED=false).' });
  }

  const { signal, expiryType = 'UNKNOWN', spotPrice = null, toEmails, signalTime } = req.body || {};
  if (!isTradeSignal(signal)) {
    return res.status(400).json({ ok: false, error: 'A BUY_CE or BUY_PE signal payload is required.' });
  }

  const envRecipients = parseEmailList(process.env.ALERT_EMAIL_TO || '');
  const payloadRecipients = Array.isArray(toEmails) ? toEmails : parseEmailList(toEmails || '');
  const recipients = payloadRecipients.length ? payloadRecipients : envRecipients;
  if (!recipients.length) {
    return res.status(400).json({ ok: false, error: 'No recipient configured. Set ALERT_EMAIL_TO or pass toEmails.' });
  }

  try {
    const transporter = getMailTransporter();
    const from = process.env.ALERT_EMAIL_FROM;
    const signalLabel = signal.signal === 'BUY_CE' ? 'BUY CALL (CE)' : 'BUY PUT (PE)';
    const nowIso = signalTime || new Date().toISOString();
    const expiryTag = normalizeExpiryTag(expiryType);
    const subject = `[Options Alert][${expiryTag}] ${signalLabel}`;
    const latestPdf = getLatestPdfAttachment();

    const text = [
      `Signal: ${signalLabel}`,
      `Expiry Type: ${expiryType}`,
      `Time: ${nowIso}`,
      `Spot Price: ${spotPrice ?? 'N/A'}`,
      `Strike: ${signal.strike ?? 'N/A'}`,
      `Entry Price: ${signal.entryPrice ?? 'N/A'}`,
      `Stop Loss: ${signal.stoploss ?? 'N/A'}`,
      `Target 1: ${signal.target1 ?? 'N/A'}`,
      `Target 2: ${signal.target2 ?? 'N/A'}`,
      `Target 3: ${signal.target3 ?? 'N/A'}`,
      `Confidence: ${signal.confidence ?? 'N/A'}`,
      `Strength: ${signal.strength ?? 'N/A'}`,
      `Message: ${signal.message || ''}`,
    ].join('\n');

    const html = `
      <div style="font-family:Arial,sans-serif;line-height:1.5;">
        <h2 style="margin:0 0 12px;">Options Signal Alert</h2>
        <p><strong>Signal:</strong> ${signalLabel}</p>
        <p><strong>Expiry Type:</strong> ${expiryType}</p>
        <p><strong>Time:</strong> ${nowIso}</p>
        <p><strong>Spot Price:</strong> ${spotPrice ?? 'N/A'}</p>
        <hr />
        <p><strong>Strike:</strong> ${signal.strike ?? 'N/A'}</p>
        <p><strong>Entry Price:</strong> ${signal.entryPrice ?? 'N/A'}</p>
        <p><strong>Stop Loss:</strong> ${signal.stoploss ?? 'N/A'}</p>
        <p><strong>Target 1:</strong> ${signal.target1 ?? 'N/A'}</p>
        <p><strong>Target 2:</strong> ${signal.target2 ?? 'N/A'}</p>
        <p><strong>Target 3:</strong> ${signal.target3 ?? 'N/A'}</p>
        <p><strong>Confidence:</strong> ${signal.confidence ?? 'N/A'}</p>
        <p><strong>Strength:</strong> ${signal.strength ?? 'N/A'}</p>
        <p><strong>Message:</strong> ${signal.message || ''}</p>
      </div>
    `;

    const result = await transporter.sendMail({
      from,
      to: recipients.join(','),
      subject,
      text,
      html,
      attachments: latestPdf
        ? [{
            filename: latestPdf.filename,
            path: latestPdf.path,
          }]
        : [],
    });

    res.json({
      ok: true,
      messageId: result.messageId,
      accepted: result.accepted || [],
      rejected: result.rejected || [],
      attachment: latestPdf ? latestPdf.filename : null,
    });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/reports/upload', express.raw({ type: 'application/pdf', limit: '50mb' }), async (req, res) => {
  try {
    const data = req.body;
    if (!data || !Buffer.isBuffer(data) || data.length === 0) {
      return res.status(400).json({ ok: false, error: 'PDF binary body is required.' });
    }

    const requestedName = String(req.headers['x-report-filename'] || '').trim();
    const baseName = path.basename(requestedName || `index-options-report-${new Date().toISOString().slice(0, 10)}.pdf`);
    const fileName = baseName.toLowerCase().endsWith('.pdf') ? baseName : `${baseName}.pdf`;

    const reportDir = getReportsDir();
    fs.mkdirSync(reportDir, { recursive: true });
    const fullPath = path.join(reportDir, fileName);
    fs.writeFileSync(fullPath, data);

    return res.json({ ok: true, fileName, bytes: data.length });
  } catch (error) {
    return res.status(500).json({ ok: false, error: error.message });
  }
});

app.get('/api/snapshots/latest/:expiryType', async (req, res) => {
  const expiryType = String(req.params.expiryType || '');
  if (!expiryType) return res.status(400).json({ error: 'expiryType is required' });

  try {
    const pool = await getPool();
    const snapshotReq = pool.request();
    snapshotReq.input('ExpiryType', sql.NVarChar(40), expiryType);
    const snapshotResult = await snapshotReq.query(`
      SELECT TOP 1 SnapshotId, ExpiryType, FileName, FileLastModified, SourceFolder, UnderlyingValue, PreviousClose, ImportedAt
      FROM dbo.OptionChainSnapshots
      WHERE ExpiryType = @ExpiryType
      ORDER BY ImportedAt DESC, SnapshotId DESC;
    `);

    if (!snapshotResult.recordset.length) {
      return res.json({ snapshot: null, rows: [] });
    }

    const snapshot = snapshotResult.recordset[0];
    const rowsReq = pool.request();
    rowsReq.input('SnapshotId', sql.BigInt, snapshot.SnapshotId);
    const rowsResult = await rowsReq.query(`
      SELECT
        Strike, CallOI, CallOIChange, CallVolume, CallIV, CallLTP, CallChange, CallBidQty, CallBid, CallAsk, CallAskQty,
        PutBidQty, PutBid, PutAsk, PutAskQty, PutChange, PutLTP, PutIV, PutVolume, PutOIChange, PutOI
      FROM dbo.OptionChainRows
      WHERE SnapshotId = @SnapshotId
      ORDER BY Strike;
    `);

    const rows = rowsResult.recordset.map((r) => ({
      strike: num(r.Strike),
      call: {
        oi: num(r.CallOI),
        oiChange: num(r.CallOIChange),
        volume: num(r.CallVolume),
        iv: num(r.CallIV),
        ltp: num(r.CallLTP),
        change: num(r.CallChange),
        bidQty: num(r.CallBidQty),
        bid: num(r.CallBid),
        ask: num(r.CallAsk),
        askQty: num(r.CallAskQty),
      },
      put: {
        bidQty: num(r.PutBidQty),
        bid: num(r.PutBid),
        ask: num(r.PutAsk),
        askQty: num(r.PutAskQty),
        change: num(r.PutChange),
        ltp: num(r.PutLTP),
        iv: num(r.PutIV),
        volume: num(r.PutVolume),
        oiChange: num(r.PutOIChange),
        oi: num(r.PutOI),
      },
    }));

    res.json({ snapshot, rows });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/snapshots/history/:expiryType', async (req, res) => {
  const expiryType = String(req.params.expiryType || '');
  const limit = Math.min(Math.max(Number(req.query.limit || 200), 1), 5000);

  if (!expiryType) return res.status(400).json({ error: 'expiryType is required' });

  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('ExpiryType', sql.NVarChar(40), expiryType);
    request.input('LimitRows', sql.Int, limit);
    const result = await request.query(`
      SELECT TOP (@LimitRows) SnapshotId, ExpiryType, FileName, FileLastModified, SourceFolder, UnderlyingValue, PreviousClose, ImportedAt
      FROM dbo.OptionChainSnapshots
      WHERE ExpiryType = @ExpiryType
      ORDER BY ImportedAt DESC, SnapshotId DESC;
    `);
    res.json({ rows: result.recordset });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/snapshots/spot-series/:expiryType', async (req, res) => {
  const expiryType = String(req.params.expiryType || '');
  const limit = Math.min(Math.max(Number(req.query.limit || 2000), 50), 10000);
  const tfMin = Math.min(Math.max(Number(req.query.tf || 3), 1), 60);
  if (!expiryType) return res.status(400).json({ error: 'expiryType is required' });

  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('ExpiryType', sql.NVarChar(40), expiryType);
    request.input('LimitRows', sql.Int, limit);

    const snapResult = await request.query(`
      ;WITH snap AS (
        SELECT TOP (@LimitRows)
          SnapshotId, ImportedAt, UnderlyingValue, PreviousClose
        FROM dbo.OptionChainSnapshots
        WHERE ExpiryType = @ExpiryType
        ORDER BY ImportedAt DESC, SnapshotId DESC
      )
      SELECT SnapshotId, ImportedAt, UnderlyingValue, PreviousClose
      FROM snap
      ORDER BY ImportedAt ASC, SnapshotId ASC;
    `);

    const snaps = (snapResult.recordset || []).map((r) => ({
      snapshotId: Number(r.SnapshotId),
      importedAt: r.ImportedAt,
      underlyingValue: num(r.UnderlyingValue),
      previousClose: num(r.PreviousClose),
    }));
    const ids = snaps.map((s) => s.snapshotId).filter((v) => Number.isFinite(v) && v > 0);

    const derivedBySnapshot = new Map();
    if (ids.length) {
      const idList = ids.join(',');
      const rowsResult = await pool.request().query(`
        SELECT SnapshotId, Strike, CallLTP, PutLTP
        FROM dbo.OptionChainRows
        WHERE SnapshotId IN (${idList});
      `);
      const bucket = new Map();
      for (const r of rowsResult.recordset || []) {
        const sid = Number(r.SnapshotId);
        if (!bucket.has(sid)) bucket.set(sid, []);
        bucket.get(sid).push({
          strike: num(r.Strike),
          callLtp: num(r.CallLTP),
          putLtp: num(r.PutLTP),
        });
      }

      for (const [sid, rows] of bucket.entries()) {
        const candidates = rows
          .filter((x) => x.strike > 0 && x.callLtp > 0 && x.putLtp > 0)
          .map((x) => ({
            spot: x.strike + (x.callLtp - x.putLtp),
            diff: Math.abs(x.callLtp - x.putLtp),
          }))
          .filter((x) => x.spot > 10000 && x.spot < 100000)
          .sort((a, b) => a.diff - b.diff);
        if (!candidates.length) continue;
        const top = candidates.slice(0, Math.min(9, candidates.length)).map((c) => c.spot).sort((a, b) => a - b);
        const mid = top[Math.floor(top.length / 2)];
        derivedBySnapshot.set(sid, safeRound(mid, 2));
      }
    }

    const ticks = snaps
      .map((s) => ({
        snapshotId: s.snapshotId,
        importedAt: s.importedAt,
        close: s.underlyingValue > 0 ? s.underlyingValue : num(derivedBySnapshot.get(s.snapshotId)),
        previousClose: s.previousClose,
      }))
      .filter((t) => t.close > 0);

    const toBucketMs = (dt) => {
      const d = new Date(dt);
      if (Number.isNaN(d.getTime())) return null;
      const istMs = d.getTime() + (330 * 60 * 1000);
      const tf = tfMin * 60 * 1000;
      const floored = Math.floor(istMs / tf) * tf;
      return floored;
    };

    const byBucket = new Map();
    for (const t of ticks) {
      const key = toBucketMs(t.importedAt);
      if (key == null) continue;
      const prev = byBucket.get(key);
      if (!prev) {
        byBucket.set(key, {
          bucketIstMs: key,
          open: t.close,
          high: t.close,
          low: t.close,
          close: t.close,
          ticks: 1,
          previousClose: t.previousClose || null,
        });
      } else {
        prev.high = Math.max(prev.high, t.close);
        prev.low = Math.min(prev.low, t.close);
        prev.close = t.close;
        prev.ticks += 1;
        if (!prev.previousClose && t.previousClose) prev.previousClose = t.previousClose;
      }
    }

    const candles = Array.from(byBucket.values())
      .sort((a, b) => a.bucketIstMs - b.bucketIstMs)
      .map((c, i) => {
        const utcMs = c.bucketIstMs - (330 * 60 * 1000);
        return {
          idx: i + 1,
          bucketStart: new Date(utcMs).toISOString(),
          open: safeRound(c.open, 2),
          high: safeRound(c.high, 2),
          low: safeRound(c.low, 2),
          close: safeRound(c.close, 2),
          ticks: c.ticks,
          previousClose: c.previousClose == null ? null : safeRound(c.previousClose, 2),
        };
      });

    res.json({ tfMin, rows: candles });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/snapshots/oi-history/:expiryType', async (req, res) => {
  const expiryType = String(req.params.expiryType || '');
  const strike = Number(req.query.strike);
  const limit = Math.min(Math.max(Number(req.query.limit || 500), 1), 5000);

  if (!expiryType) return res.status(400).json({ error: 'expiryType is required' });
  if (!Number.isFinite(strike) || strike <= 0) {
    return res.status(400).json({ error: 'Valid strike is required' });
  }

  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('ExpiryType', sql.NVarChar(40), expiryType);
    request.input('Strike', sql.Decimal(18, 2), strike);
    request.input('LimitRows', sql.Int, limit);

    const result = await request.query(`
      ;WITH snap AS (
        SELECT TOP (@LimitRows)
          s.SnapshotId, s.ExpiryType, s.FileName, s.ImportedAt, r.Strike, r.CallOI, r.PutOI
        FROM dbo.OptionChainSnapshots s
        INNER JOIN dbo.OptionChainRows r ON r.SnapshotId = s.SnapshotId
        WHERE s.ExpiryType = @ExpiryType
          AND r.Strike = @Strike
        ORDER BY s.ImportedAt DESC, s.SnapshotId DESC
      )
      SELECT SnapshotId, ExpiryType, FileName, ImportedAt, Strike, CallOI, PutOI
      FROM snap
      ORDER BY ImportedAt ASC, SnapshotId ASC;
    `);

    res.json({ rows: result.recordset });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/snapshots/strike-series/:expiryType', async (req, res) => {
  const expiryType = String(req.params.expiryType || '');
  const strike = Number(req.query.strike);
  const sideRaw = String(req.query.side || 'CE').trim().toUpperCase();
  const side = sideRaw === 'PE' ? 'PE' : 'CE';
  const limit = Math.min(Math.max(Number(req.query.limit || 800), 50), 5000);

  if (!expiryType) return res.status(400).json({ error: 'expiryType is required' });
  if (!Number.isFinite(strike) || strike <= 0) {
    return res.status(400).json({ error: 'Valid strike is required' });
  }

  try {
    const pool = await getPool();
    const request = pool.request();
    request.input('ExpiryType', sql.NVarChar(40), expiryType);
    request.input('Strike', sql.Decimal(18, 2), strike);
    request.input('LimitRows', sql.Int, limit);

    const result = await request.query(`
      ;WITH snap AS (
        SELECT TOP (@LimitRows)
          s.SnapshotId, s.ImportedAt, r.Strike, r.CallLTP, r.PutLTP
        FROM dbo.OptionChainSnapshots s
        INNER JOIN dbo.OptionChainRows r ON r.SnapshotId = s.SnapshotId
        WHERE s.ExpiryType = @ExpiryType
          AND r.Strike = @Strike
        ORDER BY s.ImportedAt DESC, s.SnapshotId DESC
      )
      SELECT SnapshotId, ImportedAt, Strike, CallLTP, PutLTP
      FROM snap
      ORDER BY ImportedAt ASC, SnapshotId ASC;
    `);

    const rows = (result.recordset || []).map((r) => {
      const callClose = num(r.CallLTP);
      const putClose = num(r.PutLTP);
      return {
        snapshotId: Number(r.SnapshotId),
        importedAt: r.ImportedAt,
        strike: num(r.Strike),
        callClose,
        putClose,
        close: side === 'PE' ? putClose : callClose,
      };
    });

    res.json({ side, rows });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

ensureSchema()
  .then(() => {
    cleanupExpiredExpiryCalendar()
      .then((count) => {
        if (count > 0) console.log(`ExpiryCalendar cleanup removed ${count} expired row(s)`);
      })
      .catch((e) => console.error('ExpiryCalendar cleanup failed:', e.message || e));
    setInterval(() => {
      cleanupExpiredExpiryCalendar().catch((e) => {
        console.error('ExpiryCalendar scheduled cleanup failed:', e.message || e);
      });
    }, 24 * 60 * 60 * 1000);

    if (AUTO_LEARNING_ENABLED) {
      runAutoLearningCycle({ trigger: 'BOOTSTRAP' }).catch((e) => {
        console.error('Auto-learning bootstrap failed:', e.message || e);
      });
      setInterval(() => {
        runAutoLearningCycle({ trigger: 'SCHEDULE' }).catch((e) => {
          console.error('Auto-learning schedule run failed:', e.message || e);
        });
      }, AUTO_LEARNING_INTERVAL_MIN * 60 * 1000);
      console.log(`Auto-learning loop enabled: every ${AUTO_LEARNING_INTERVAL_MIN} minute(s)`);
    } else {
      console.log('Auto-learning loop disabled by AUTO_LEARNING_ENABLED=false');
    }

    app.listen(port, () => {
      console.log(`Options SQL API listening on http://localhost:${port}`);
    });
  })
  .catch((error) => {
    console.error('Failed to start API:', error);
    process.exit(1);
  });

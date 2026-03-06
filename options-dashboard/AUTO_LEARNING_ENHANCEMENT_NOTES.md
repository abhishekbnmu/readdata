# Auto-Learning System - Enhancement Notes

## 📋 Current Implementation Overview

The auto-learning system in your dashboard is a sophisticated adaptive trading signal optimizer. Here's what it currently does:

### Current Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    AUTO-LEARNING FLOW                           │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  1. COLLECT DATA                                               │
│     └─→ Fetch closed signals from SQL (last 365 days)          │
│                                                                 │
│  2. BUILD MODEL                                                │
│     ├─→ createAdaptiveProfile() - Overall + per-signal stats  │
│     └─→ buildModelLearning() - ML model with train/test split  │
│                                                                 │
│  3. VALIDATE (Out-of-Sample Gate)                              │
│     ├─→ 80/20 train/test split                                 │
│     ├─→ Threshold optimization                                  │
│     └─→ Uplift calculation                                      │
│                                                                 │
│  4. DEPLOY                                                     │
│     ├─→ If gate passed → Promote new profile                   │
│     └─→ If live performance degrades → Rollback                │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Key Components

| Component | Purpose | Location |
|-----------|---------|----------|
| `createAdaptiveProfile()` | Aggregates stats by regime, flow bias, IV bucket | server.js:847 |
| `buildModelLearning()` | ML model training with train/test split | server.js:1016 |
| `trainCategoricalModel()` | Logistic regression-style feature effects | server.js:901 |
| `runAutoLearningCycle()` | Main orchestrator | server.js:1215 |

---

## ⚠️ Current Limitations & Issues

### 1. **Insufficient Data Requirements**
```javascript
// Current: Requires 120 minimum trades
if (sorted.length < 120) {
  return { enabled: false, reason: 'Need at least 120 closed trades' };
}
```
**Issue**: Most users won't have 120 closed trades, especially initially.

### 2. **Static Train/Test Split**
```javascript
// Current: Fixed 80/20 split, no cross-validation
const splitAt = Math.floor(sorted.length * 0.8);
```
**Issue**: Single split may not represent true model performance.

### 3. **No Feature Selection**
- Uses ALL features: `SignalType`, `DteBucket`, `MarketRegime`, `FlowBias`, `IVBucket`, `Strength`, `ConfidenceBucket`
- No importance ranking or selection
- May overfit with too many features on small datasets

### 4. **Threshold Optimization is Basic**
```javascript
// Current: Simple grid search
for (let t = 0.45; t <= 0.75; t += 0.01) {
  // ...
}
```
**Issue**: Doesn't consider trade-off between win rate and expectancy.

### 5. **No Time-Series Awareness**
- Treats all trades equally regardless of when they occurred
- Recent performance may be more relevant than old data

### 6. **Missing Confidence Calibration**
- No probability calibration (e.g., Platt scaling, isotonic regression)
- Predicted probabilities may not match actual win rates

### 7. **Limited Rollback Logic**
- Only checks expectancy and win rate drawdown
- No consideration of trade frequency or market regime changes

### 8. **No Ensemble Methods**
- Single model approach
- No bagging or boosting for stability

---

## 🎯 Recommended Enhancements

### Priority 1: Data Requirements & Collection

```javascript
// RECOMMENDATION: Reduce minimum threshold with fallback
function buildModelLearning(rows) {
  const sorted = rows
    .slice()
    .filter((r) => r.ClosedAt)
    .sort((a, b) => new Date(a.ClosedAt) - new Date(b.ClosedAt));

  // Enhanced: Tiered approach
  if (sorted.length < 30) {
    return {
      enabled: false,
      mode: 'MINIMUM_DATA',
      reason: 'Need at least 30 trades. Current: ' + sorted.length,
      fallbackProfile: createAdaptiveProfile(rows), // Use simple stats
    };
  }

  if (sorted.length < 120) {
    return {
      enabled: true,
      mode: 'REDUCED_SAMPLE',
      reason: 'Using reduced sample (80/20 but limited features)',
      // Use only top 3 features
    };
  }

  // Full ML model for large samples
  // ...
}
```

### Priority 2: Time-Weighted Learning

```javascript
// RECOMMENDATION: Weight recent trades more heavily
function buildFeatureRows(rows, decayFactor = 0.98) {
  return rows.map((row, index) => ({
    ...row,
    Win: num(row.PnlPoints) > 0 ? 1 : 0,
    ConfidenceBucket: confidenceBucket(row.Confidence),
    // Add recency weight (newer = higher weight)
    Weight: Math, rows.length -.pow(decayFactor 1 - index),
  }));
}

// RECOMMENDATION: Use only recent data for training
const RECENT_DAYS_LIMIT = 90; // Max 90 days of data
function fetchClosedSignals(pool, days) {
  const effectiveDays = Math.min(days, RECENT_DAYS_LIMIT);
  // ... fetch only recent trades
}
```

### Priority 3: Cross-Validation

```javascript
// RECOMMENDATION: K-Fold Cross-Validation
function buildModelLearningWithCV(rows, k = 5) {
  const sorted = rows
    .slice()
    .filter((r) => r.ClosedAt)
    .sort((a, b) => new Date(a.ClosedAt) - new Date(b.ClosedAt));

  if (sorted.length < 50) return buildModelLearningLegacy(rows);

  const foldSize = Math.floor(sorted.length / k);
  const cvResults = [];

  for (let i = 0; i < k; i++) {
    const testStart = i * foldSize;
    const testEnd = testStart + foldSize;
    const trainRows = [
      ...sorted.slice(0, testStart),
      ...sorted.slice(testEnd)
    ];
    const testRows = sorted.slice(testStart, testEnd);

    const model = trainCategoricalModel(buildFeatureRows(trainRows));
    const scored = testRows.map(r => ({
      ...r,
      Pred: predictProbability(model, r)
    }));

    cvResults.push(computeSubsetMetrics(scored));
  }

  // Average CV results
  const avgExpectancy = cvResults.reduce((s, r) => s + r.expectancy, 0) / k;
  const avgWinRate = cvResults.reduce((s, r) => s + r.winRate, 0) / k;

  // Final model on all data
  const fullModel = trainCategoricalModel(buildFeatureRows(sorted));

  return {
    enabled: true,
    cv: { avgExpectancy, avgWinRate, folds: cvResults },
    model: fullModel,
  };
}
```

### Priority 4: Feature Selection

```javascript
// RECOMMENDATION: Select top features based on chi-square or mutual information
function selectTopFeatures(rows, maxFeatures = 4) {
  const features = ['SignalType', 'DteBucket', 'MarketRegime', 'FlowBias', 'IVBucket', 'Strength', 'ConfidenceBucket'];
  const featureScores = features.map(feature => {
    const buckets = {};
    for (const row of rows) {
      const key = String(row?.[feature] || 'UNKNOWN');
      if (!buckets[key]) buckets[key] = { wins: 0, total: 0 };
      buckets[key].wins += row.Win;
      buckets[key].total += 1;
    }

    // Calculate chi-square-like score
    const wins = rows.filter(r => r.Win === 1).length;
    const expectedWinRate = wins / rows.length;
    let chiSquare = 0;

    Object.values(buckets).forEach(bucket => {
      const expected = bucket.total * expectedWinRate;
      const observed = bucket.wins;
      if (expected > 0) {
        chiSquare += Math.pow(observed - expected, 2) / expected;
      }
    });

    return { feature, score: chiSquare };
  });

  return featureScores
    .sort((a, b) => b.score - a.score)
    .slice(0, maxFeatures)
    .map(f => f.feature);
}
```

### Priority 5: Probability Calibration

```javascript
// RECOMMENDATION: Platt Scaling for probability calibration
function calibrateProbabilities(trainRows, testRows) {
  const model = trainCategoricalModel(trainRows);
  const trainPredictions = trainRows.map(r => ({
    pred: predictProbability(model, r),
    actual: r.Win
  }));

  // Fit Platt scaling: pred_calibrated = 1 / (1 + exp(a*pred + b))
  // Using simple linear regression on log-odds
  const calibrated = trainPredictions.map(p => ({
    pred: p.pred,
    logOdds: Math.log((p.actual + 1) / (2 - p.actual)),
    calibrated: p.pred
  }));

  // Apply to test set
  return testRows.map(r => ({
    ...r,
    PredCalibrated: predictProbability(model, r) // Simplified - needs proper Platt fit
  }));
}
```

### Priority 6: Enhanced Threshold Optimization

```javascript
// RECOMMENDATION: Multi-objective threshold optimization
function optimizeThreshold(trainScored) {
  const results = [];

  for (let t = 0.40; t <= 0.80; t += 0.01) {
    const subset = trainScored.filter(r => r.Pred >= t);
    if (subset.length < 10) continue;

    const m = computeSubsetMetrics(subset);
    const coverage = subset.length / trainScored.length;

    // Combined score: balance expectancy, win rate, and coverage
    const score = {
      threshold: t,
      expectancy: m.expectancy,
      winRate: m.winRate,
      coverage: coverage,
      // Kelly criterion-like score
      kellyScore: m.expectancy * (m.winRate / 100) - (1 - m.winRate / 100),
      // Combined objective
      objective: (m.expectancy + 5) * Math.sqrt(coverage) * (m.winRate / 100),
    };
    results.push(score);
  }

  // Return Pareto-optimal thresholds
  return results.sort((a, b) => b.objective - a.objective);
}
```

### Priority 7: Regime-Aware Learning

```javascript
// RECOMMENDATION: Separate models per market regime
function buildRegimeSpecificModels(rows) {
  const regimes = ['BULLISH', 'BEARISH', 'NEUTRAL', 'UNKNOWN'];
  const models = {};

  for (const regime of regimes) {
    const regimeRows = rows.filter(r => r.MarketRegime === regime);
    if (regimeRows.length >= 30) {
      models[regime] = buildModelLearning(regimeRows);
    }
  }

  return {
    byRegime: models,
    fallback: buildModelLearning(rows), // Overall model
    selectModel(regime) {
      return models[regime] || this.fallback;
    }
  };
}
```

### Priority 8: Better Rollback Logic

```javascript
// RECOMMENDATION: Multi-factor rollback decision
function shouldRollback(recentStats, baseline, config) {
  const {
    minRecentTrades = 20,
    expectancyDrawdownThreshold = 0.25,
    winRateDrawdownThreshold = 6,
    minWinRate = 35, // Absolute minimum win rate
  } = config;

  // Must have minimum recent trades
  if (recentStats.totalTrades < minRecentTrades) {
    return { shouldRollback: false, reason: 'Insufficient recent trades' };
  }

  // Calculate drawdown percentages
  const expectancyDD = baseline.expectancy > 0
    ? (baseline.expectancy - recentStats.expectancy) / baseline.expectancy
    : 0;

  const winRateDD = baseline.winRate > 0
    ? (baseline.winRate - recentStats.winRate)
    : 0;

  // Multi-factor check
  const reasons = [];

  if (expectancyDD > expectancyDrawdownThreshold) {
    reasons.push(`Expectancy drawdown: ${(expectancyDD * 100).toFixed(1)}%`);
  }

  if (winRateDD > winRateDrawdownThreshold) {
    reasons.push(`Win rate drop: ${winRateDD.toFixed(1)}%`);
  }

  if (recentStats.winRate < minWinRate) {
    reasons.push(`Absolute win rate below ${minWinRate}%`);
  }

  // Check if in unfavorable market regime
  if (recentStats.regimePerformance) {
    const badRegimes = Object.entries(recentStats.regimePerformance)
      .filter(([_, stats]) => stats.expectancy < -10);
    if (badRegimes.length > 0) {
      reasons.push(`Poor performance in regime(s): ${badRegimes.map(r => r[0]).join(', ')}`);
    }
  }

  return {
    shouldRollback: reasons.length > 0,
    reasons,
    details: { expectancyDD, winRateDD }
  };
}
```

---

## 🚀 Implementation Roadmap

### Phase 1: Quick Wins (1-2 hours)
1. ✅ Reduce minimum data threshold to 30 trades
2. ✅ Add time-weighted decay
3. ✅ Limit data to 90 days max
4. ✅ Add more logging for debugging

### Phase 2: Core Improvements (1 day)
1. Implement K-fold cross-validation
2. Add feature selection
3. Improve threshold optimization
4. Add probability calibration

### Phase 3: Advanced Features (2-3 days)
1. Regime-specific models
2. Ensemble methods (bagging)
3. Enhanced rollback logic
4. Performance dashboards

### Phase 4: Production Hardening (1 week)
1. A/B testing framework
2. Feature store for historical features
3. Model versioning in database
4. Real-time monitoring alerts

---

## 📊 Monitoring Recommendations

Add these metrics to your learning analytics page:

```javascript
// Recommended dashboard metrics
const learningMetrics = {
  // Model quality
  modelAccuracy: 'Predicted vs actual win rate correlation',
  calibrationError: 'Mean absolute calibration error',
  featureImportance: 'Ranked list of features by predictive power',

  // Performance tracking
  rollingWinRate: 'Win rate over last N trades',
  rollingExpectancy: 'Expectancy over last N trades',
  sharpeLikeRatio: 'Expectancy / StdDev of returns',

  // Degradation detection
  regimeDrift: 'How current regime differs from training',
  volatilityRegime: 'IV percentile vs training period',
  timeDecay: 'Performance degradation over time',
};
```

---

## 🔧 Configuration Recommendations

Update your `.env` with these tuning parameters:

```bash
# Learning Configuration
AUTO_LEARNING_MIN_TRADES=30           # Minimum for basic profile
AUTO_LEARNING_FULL_MODEL_TRADES=120   # Minimum for ML model
AUTO_LEARNING_MAX_DAYS=90             # Max historical data
AUTO_LEARNING_CV_FOLDS=5              # Cross-validation folds
AUTO_LEARNING_FEATURE_LIMIT=4         # Max features to use
AUTO_LEARNING_TIME_DECAY=0.98         # Recency weight (per trade)

# Rollback Configuration
AUTO_LEARNING_MIN_RECENT_FOR_ROLLBACK=20
AUTO_LEARNING_EXPECTANCY_DRAWDOWN=0.25
AUTO_LEARNING_WINRATE_DRAWDOWN=6
AUTO_LEARNING_MIN_WINRATE=35          # Absolute minimum
```

---

## 📝 Summary

Your auto-learning system has a **solid foundation** with:
- ✅ Proper train/test split
- ✅ Out-of-sample validation gate
- ✅ Rollback mechanism for degradation
- ✅ Adaptive profile by signal type
- ✅ Confidence bucket stratification

**What's missing:**
- ❌ Data-efficient learning (too high threshold)
- ❌ Cross-validation
- ❌ Feature selection
- ❌ Time-weighted learning
- ❌ Probability calibration
- ❌ Regime-aware models
- ❌ Comprehensive monitoring

The suggestions above will make the system more robust, especially for users with limited historical data and in changing market conditions.

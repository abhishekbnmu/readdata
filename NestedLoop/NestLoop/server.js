import express from 'express'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import https from 'https'
import http from 'http'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
const PORT = 3001

// Enable JSON body parsing
app.use(express.json())

// Configuration storage
const configFile = path.join(__dirname, 'config.json')
let config = { weeklyDataUrl: '', monthlyDataUrl: '', nextMonthDataUrl: '' }
let fetchStatus = { weekly: null, monthly: null, nextMonth: null }

// Load config on startup
function loadConfig() {
  try {
    if (fs.existsSync(configFile)) {
      const data = fs.readFileSync(configFile, 'utf8')
      config = JSON.parse(data)
    }
  } catch (err) {
    console.error('Error loading config:', err.message)
  }
}

// Save config to file
function saveConfig() {
  try {
    fs.writeFileSync(configFile, JSON.stringify(config, null, 2))
  } catch (err) {
    console.error('Error saving config:', err.message)
  }
}

// Fetch data from external URL
async function fetchFromURL(url, timeout = 15000) {
  return new Promise((resolve) => {
    const startTime = Date.now()
    const timeoutId = setTimeout(() => {
      resolve({ 
        success: false, 
        error: 'Timeout - API took too long to respond', 
        statusCode: 0,
        responseTime: Date.now() - startTime 
      })
    }, timeout)

    const fetchUrl = (urlString) => {
      const urlObj = new URL(urlString)
      const protocol = urlObj.protocol === 'https:' ? https : http
      
      const req = protocol.get(urlString, { 
        headers: { 
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        },
        timeout: timeout 
      }, (res) => {
        let data = ''
        
        res.on('data', chunk => {
          data += chunk
        })
        
        res.on('end', () => {
          clearTimeout(timeoutId)
          const responseTime = Date.now() - startTime
          
          if (res.statusCode === 429) {
            resolve({ 
              success: false, 
              error: 'Rate limited (429) - API is blocking requests', 
              statusCode: 429,
              responseTime 
            })
          } else if (res.statusCode === 403) {
            resolve({ 
              success: false, 
              error: 'Forbidden (403) - Access denied', 
              statusCode: 403,
              responseTime 
            })
          } else if (res.statusCode >= 500) {
            resolve({ 
              success: false, 
              error: `Server error (${res.statusCode})`, 
              statusCode: res.statusCode,
              responseTime 
            })
          } else if (res.statusCode === 200) {
            try {
              const json = JSON.parse(data)
              resolve({ 
                success: true, 
                data: json, 
                statusCode: 200,
                responseTime,
                dataSize: data.length 
              })
            } catch (parseErr) {
              resolve({ 
                success: false, 
                error: 'Invalid JSON response', 
                statusCode: 200,
                responseTime 
              })
            }
          } else {
            resolve({ 
              success: false, 
              error: `HTTP ${res.statusCode}`, 
              statusCode: res.statusCode,
              responseTime 
            })
          }
        })
      })
      
      req.on('error', (err) => {
        clearTimeout(timeoutId)
        const responseTime = Date.now() - startTime
        resolve({ 
          success: false, 
          error: err.message, 
          statusCode: 0,
          responseTime 
        })
      })
      
      req.on('timeout', () => {
        clearTimeout(timeoutId)
        req.abort()
      })
    }
    
    fetchUrl(url)
  })
}

// Periodic fetch (every 5 minutes) to monitor for blocking
setInterval(async () => {
  console.log(`\n[${new Date().toISOString()}] 📡 Checking API accessibility...`)
  
  if (config.weeklyDataUrl) {
    const result = await fetchFromURL(config.weeklyDataUrl)
    fetchStatus.weekly = { 
      timestamp: new Date().toISOString(),
      ...result 
    }
    console.log(`Weekly: ${result.success ? '✅ OK' : '❌ ' + result.error} (${result.responseTime}ms)`)
  }
  
  if (config.monthlyDataUrl) {
    const result = await fetchFromURL(config.monthlyDataUrl)
    fetchStatus.monthly = { 
      timestamp: new Date().toISOString(),
      ...result 
    }
    console.log(`Monthly: ${result.success ? '✅ OK' : '❌ ' + result.error} (${result.responseTime}ms)`)
  }
  
  if (config.nextMonthDataUrl) {
    const result = await fetchFromURL(config.nextMonthDataUrl)
    fetchStatus.nextMonth = { 
      timestamp: new Date().toISOString(),
      ...result 
    }
    console.log(`Next Month: ${result.success ? '✅ OK' : '❌ ' + result.error} (${result.responseTime}ms)`)
  }
}, 5 * 60 * 1000) // 5 minutes

// API endpoint: /api/latest-files
// Returns the latest CSV file in each folder (weekly, monthly, next_month)
app.get('/api/latest-files', (req, res) => {
  const folders = {
    'weekly': 'public/data/weekly_data',
    'monthly': 'public/data/monthly_data',
    'next_month': 'public/data/next_month_data'
  }

  const result = {}

  for (const [key, folderPath] of Object.entries(folders)) {
    const fullPath = path.join(__dirname, folderPath)
    
    try {
      // Read all files in the directory
      const files = fs.readdirSync(fullPath)
      
      // Filter for CSV files only
      const csvFiles = files.filter(f => f.endsWith('.csv'))
      
      if (csvFiles.length === 0) {
        result[key] = { file: null, path: null, mtime: null }
        continue
      }
      
      // Get file stats and find the latest one by modification time
      let latestFile = null
      let latestMtime = 0
      let latestPath = null

      for (const file of csvFiles) {
        const filePath = path.join(fullPath, file)
        const stat = fs.statSync(filePath)
        const mtime = stat.mtimeMs // milliseconds since epoch
        
        if (mtime > latestMtime) {
          latestMtime = mtime
          latestFile = file
          latestPath = `/data/${key}_data/${file}`
        }
      }

      result[key] = {
        file: latestFile,
        path: latestPath,
        mtime: latestMtime,
        mtimeStr: new Date(latestMtime).toISOString()
      }
    } catch (err) {
      console.error(`Error reading folder ${folderPath}:`, err.message)
      result[key] = { file: null, path: null, mtime: null, error: err.message }
    }
  }

  res.json({
    success: true,
    timestamp: new Date().toISOString(),
    files: result
  })
})

// Configuration endpoints
app.get('/api/config', (req, res) => {
  res.json({
    success: true,
    config,
    fetchStatus
  })
})

app.post('/api/config', (req, res) => {
  const { weeklyDataUrl, monthlyDataUrl, nextMonthDataUrl } = req.body
  
  if (weeklyDataUrl) config.weeklyDataUrl = weeklyDataUrl
  if (monthlyDataUrl) config.monthlyDataUrl = monthlyDataUrl
  if (nextMonthDataUrl) config.nextMonthDataUrl = nextMonthDataUrl
  
  saveConfig()
  
  res.json({
    success: true,
    message: 'Configuration saved',
    config
  })
})

// Fetch from external URL
app.get('/api/fetch-external-data', async (req, res) => {
  const { type } = req.query // weekly, monthly, or nextMonth
  
  let url
  if (type === 'weekly') url = config.weeklyDataUrl
  else if (type === 'monthly') url = config.monthlyDataUrl
  else if (type === 'nextMonth') url = config.nextMonthDataUrl
  
  if (!url) {
    return res.json({
      success: false,
      error: 'No URL configured for this data type',
      type
    })
  }
  
  const result = await fetchFromURL(url)
  res.json({
    success: result.success,
    type,
    url,
    ...result
  })
})

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' })
})

// Load config and start server
loadConfig()

app.listen(PORT, () => {
  console.log(`📡 File metadata API server running on http://localhost:${PORT}`)
  console.log(`Endpoint: GET http://localhost:${PORT}/api/latest-files`)
  console.log(`Config: GET/POST http://localhost:${PORT}/api/config`)
  console.log(`Fetch External: GET http://localhost:${PORT}/api/fetch-external-data?type=weekly`)
  console.log(`\n⏰ API monitoring enabled - checks every 5 minutes for blocking status`)
})

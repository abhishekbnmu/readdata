import React, { useState } from 'react'
import { Bar } from 'react-chartjs-2'
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Tooltip, Legend } from 'chart.js'

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend)

export default function OIChart({ data = [] }) {
  // data: [{strike, callOI, putOI}]
  const [hoveredStrike, setHoveredStrike] = useState(null)
  
  const labels = data.map(d => String(d.strike))
  const callData = data.map(d => d.callOI ?? 0)
  const putData = data.map(d => d.putOI ?? 0)
  const totalOI = data.map(d => (d.callOI ?? 0) + (d.putOI ?? 0))

  // Find the strike with highest OI for highlighting
  const maxIndex = totalOI.length > 0 ? totalOI.indexOf(Math.max(...totalOI)) : -1

  const chartData = {
    labels,
    datasets: [
      {
        label: '📞 Call OI (Bullish Bets)',
        data: callData,
        backgroundColor: 'rgba(40, 167, 69, 0.7)',
        borderColor: 'rgba(40, 167, 69, 1)',
        borderWidth: 1,
        borderRadius: 4,
        stack: 'combined'
      },
      {
        label: '📱 Put OI (Bearish Bets)',
        data: putData,
        backgroundColor: 'rgba(220, 53, 69, 0.7)',
        borderColor: 'rgba(220, 53, 69, 1)',
        borderWidth: 1,
        borderRadius: 4,
        stack: 'combined'
      },
    ]
  }

  const chartOptions = {
    indexAxis: 'x',
    responsive: true,
    maintainAspectRatio: true,
    scales: {
      x: {
        stacked: true,
        ticks: {
          font: { size: 10 },
          maxTicksLimit: 15
        },
        title: {
          display: true,
          text: '💰 Strike Price (Left = Lower, Right = Higher)',
          font: { size: 12, weight: 'bold' }
        }
      },
      y: {
        stacked: true,
        ticks: {
          callback: (value) => {
            if (value >= 1000000) return (value / 1000000).toFixed(1) + 'M'
            if (value >= 1000) return (value / 1000).toFixed(0) + 'K'
            return value
          },
          font: { size: 10 }
        },
        title: {
          display: true,
          text: '📊 Total Open Interest (Combined Call + Put)',
          font: { size: 12, weight: 'bold' }
        }
      }
    },
    plugins: {
      legend: {
        display: true,
        position: 'top',
        labels: {
          font: { size: 12, weight: 'bold' },
          padding: 12,
          usePointStyle: true,
          boxWidth: 15
        }
      },
      tooltip: {
        enabled: true,
        backgroundColor: 'rgba(0,0,0,0.8)',
        padding: 12,
        titleFont: { size: 13, weight: 'bold' },
        bodyFont: { size: 12 },
        borderColor: '#fff',
        borderWidth: 1,
        displayColors: true,
        callbacks: {
          title: (context) => {
            const idx = context[0].dataIndex
            const strike = data[idx]?.strike
            const total = totalOI[idx]
            return `Strike ${strike} | Total OI: ${total?.toLocaleString() || 0}`
          },
          label: (context) => {
            const value = context.parsed.y
            const label = context.dataset.label
            return `${label}: ${value?.toLocaleString() || 0}`
          },
          afterLabel: (context) => {
            const idx = context.dataIndex
            const total = totalOI[idx]
            const callOI = callData[idx]
            const putOI = putData[idx]
            const ratio = (callOI / putOI).toFixed(2)
            
            return [
              '',
              `C/P Ratio: ${ratio} (${callOI > putOI ? '📈 Calls stronger' : putOI > callOI ? '📉 Puts stronger' : '⚖️ Balanced'})`
            ]
          }
        }
      }
    }
  }

  return (
    <div style={{ marginTop: 20 }}>
      <div style={{ background: '#f0f0f0', padding: 12, borderRadius: 6, marginBottom: 12 }}>
        <strong style={{ fontSize: 12, color: '#333' }}>📈 How to Read This Chart:</strong>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginTop: 8, fontSize: 11 }}>
          <div>
            <strong style={{ color: '#28a745' }}>🟢 Green (Call OI)</strong>
            <p style={{ margin: '4px 0 0 0', lineHeight: 1.4 }}>Height shows bullish positions (traders betting on UP movement)</p>
          </div>
          <div>
            <strong style={{ color: '#dc3545' }}>🔴 Red (Put OI)</strong>
            <p style={{ margin: '4px 0 0 0', lineHeight: 1.4 }}>Height shows bearish positions (traders betting on DOWN movement)</p>
          </div>
          <div>
            <strong style={{ color: '#666' }}>📊 Combined Height</strong>
            <p style={{ margin: '4px 0 0 0', lineHeight: 1.4 }}>Total OI at each strike = Institutional interest level at that price</p>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: '100%', height: 400 }}>
        <Bar data={chartData} options={chartOptions} />
      </div>

      <div style={{ background: '#e8f5e9', padding: 12, borderRadius: 6, marginTop: 12, borderLeft: '4px solid #4caf50' }}>
        <strong style={{ fontSize: 11, color: '#2e7d32' }}>💡 Quick Interpretation:</strong>
        <ul style={{ fontSize: 11, margin: '6px 0 0 0', paddingLeft: 20, lineHeight: 1.6 }}>
          <li><strong>Tall bars</strong> = Heavy institutional concentration = Key support/resistance levels</li>
          <li><strong>Green bar taller</strong> = More Call OI = Market expects UP movement 📈</li>
          <li><strong>Red bar taller</strong> = More Put OI = Market expects DOWN movement 📉</li>
          <li><strong>Hover over bars</strong> to see exact numbers and Call/Put ratio</li>
        </ul>
      </div>
    </div>
  )
}

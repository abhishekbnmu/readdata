import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api';

/**
 * Capture an element and save as multi-page PDF
 * @param {HTMLElement} element - DOM element to capture
 * @param {string} filename - PDF filename (e.g. 'options-report.pdf')
 * @returns {Promise<void>}
 */
export async function generateReportPdf(element, filename = 'options-report.pdf') {
  if (!element) return;

  const options = {
    scale: 2,
    useCORS: true,
    allowTarbitrary: true,
    backgroundColor: '#0a0e27',
    width: element.scrollWidth,
    height: element.scrollHeight,
    windowWidth: element.scrollWidth,
    windowHeight: element.scrollHeight,
    scrollX: 0,
    scrollY: 0,
  };

  const canvas = await html2canvas(element, options);
  const imgWidth = 210; // A4 mm
  const pageHeight = 297;
  const scale = imgWidth / canvas.width;
  const imgHeight = canvas.height * scale;
  const totalPages = Math.ceil(imgHeight / pageHeight) || 1;

  const pdf = new jsPDF('p', 'mm', 'a4');

  if (totalPages <= 1) {
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, imgWidth, imgHeight);
  } else {
    for (let i = 0; i < totalPages; i++) {
      if (i > 0) pdf.addPage();
      const srcY = (i * pageHeight / scale);
      const srcH = Math.min(pageHeight / scale, canvas.height - srcY);
      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      pageCanvas.height = srcH;
      const ctx = pageCanvas.getContext('2d');
      ctx.fillStyle = '#0a0e27';
      ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
      ctx.drawImage(canvas, 0, srcY, canvas.width, srcH, 0, 0, canvas.width, srcH);
      const h = Math.min(pageHeight, srcH * scale);
      pdf.addImage(pageCanvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, imgWidth, h);
    }
  }

  // Save a copy to backend Report folder for alert email attachment.
  try {
    const blob = pdf.output('blob');
    await fetch(`${API_BASE}/reports/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/pdf',
        'x-report-filename': filename,
      },
      body: blob,
    });
  } catch (error) {
    console.error('PDF upload to backend failed:', error);
  }

  pdf.save(filename);
}

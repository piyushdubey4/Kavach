import { SUPPORTED_LANGUAGES, type ScamAnalysisResult } from '../shared/types';

function sanitizeAscii(text: string): string {
  // PDF Base-14 Helvetica uses WinAnsi/Latin-1; normalize non-Latin glyphs cleanly
  return text
    .replace(/[₹]/g, 'INR ')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function pdfEscape(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars = 76): string[] {
  const clean = sanitizeAscii(text);
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function downloadVerdictPdf(result: ScamAnalysisResult): void {
  const lang = SUPPORTED_LANGUAGES.find((l) => l.code === result.language);
  const bannerRgb =
    result.verdict === 'Scam'
      ? '0.72 0.11 0.11'
      : result.verdict === 'Suspicious'
        ? '0.78 0.45 0.05'
        : '0.04 0.47 0.32';

  const ops: string[] = [
    `${bannerRgb} rg 40 760 515 48 re f`,
    `BT /F2 14 Tf 1 1 1 rg 56 779 Td (${pdfEscape(
      `KAVACH SAFETY VERDICT REPORT  |  ${result.verdict.toUpperCase()}`
    )}) Tj ET`,
    '0.82 0.85 0.88 RG 1 w 40 742 m 555 742 l S',
  ];

  let y = 716;
  const addLine = (font: 'F1' | 'F2', size: number, text: string, gap = 18) => {
    if (y < 72) return;
    ops.push(`BT /${font} ${size} Tf 0.08 0.10 0.15 rg 48 ${y} Td (${pdfEscape(text)}) Tj ET`);
    y -= gap;
  };

  addLine(
    'F2',
    12,
    `Verdict: ${result.verdict}   |   Risk Score: ${result.riskScore}/100   |   Category: ${
      sanitizeAscii(result.scamCategory) || 'General'
    }`,
    20
  );
  addLine(
    'F1',
    10,
    `Generated: ${new Date().toUTCString()}   |   Selected Language: ${lang?.label || result.language}`,
    24
  );

  const asciiHeadline = sanitizeAscii(result.headline);
  if (asciiHeadline) {
    addLine('F2', 13, 'Summary Headline:', 17);
    for (const line of wrapText(asciiHeadline, 72)) {
      addLine('F1', 11, line, 16);
    }
    y -= 6;
  }

  const asciiExplanation = sanitizeAscii(result.explanation);
  if (asciiExplanation) {
    addLine('F2', 12, 'Explanation:', 17);
    for (const line of wrapText(asciiExplanation, 76)) {
      addLine('F1', 11, line, 15);
    }
    y -= 6;
  } else {
    addLine(
      'F1',
      11,
      '(Explanation generated in regional script - view or listen inside the Kavach web app.)',
      20
    );
  }

  if (result.redFlags.length > 0) {
    addLine('F2', 12, 'Observed Signals / Red Flags:', 17);
    result.redFlags.forEach((flag, index) => {
      const wrapped = wrapText(flag, 72);
      if (wrapped.length === 0) {
        addLine('F1', 11, `${index + 1}. [Regional script signal #${index + 1}]`, 15);
      } else {
        wrapped.forEach((line, lineIdx) => {
          addLine('F1', 11, lineIdx === 0 ? `${index + 1}. ${line}` : `   ${line}`, 15);
        });
      }
    });
    y -= 6;
  }

  addLine('F2', 12, 'Recommended Safety Steps:', 17);
  result.nextSteps.forEach((step, index) => {
    const wrapped = wrapText(step, 72);
    if (wrapped.length === 0) {
      addLine('F1', 11, `${index + 1}. Do not share OTP/UPI PIN; call 1930 if money is at risk.`, 15);
    } else {
      wrapped.forEach((line, lineIdx) => {
        addLine('F1', 11, lineIdx === 0 ? `${index + 1}. ${line}` : `   ${line}`, 15);
      });
    }
  });

  y -= 10;
  addLine('F2', 11, 'National Cybercrime Helpline (India): Call 1930  |  https://cybercrime.gov.in', 18);
  addLine(
    'F1',
    10,
    `Redacted Check Snippet: ${sanitizeAscii(result.redactedSnippet) || 'Redacted submission'}`,
    16
  );

  const streamContent = ops.join('\n');
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [6 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `5 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '6 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const blob = new Blob([pdf], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `kavach-verdict-${result.verdict.toLowerCase().replace(/\s+/g, '-')}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

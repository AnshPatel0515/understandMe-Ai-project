import { jsPDF } from 'jspdf';
import {
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { ExplanationResult } from '../types';
import type {
  ComparisonResult,
  FormGuideResult,
  MindMapData,
  PresentationDeck,
  QuizResponse,
  ResumeAnalysis,
  StudyGuideResult,
  VideoResult,
  WebsiteResult,
} from './toolsApi';

export type ExportSection =
  | { type: 'heading'; text: string; level?: 1 | 2 }
  | { type: 'paragraph'; text: string }
  | { type: 'bullets'; items: string[] }
  | { type: 'numbered'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] };

export interface ExportDocument {
  title: string;
  subtitle?: string;
  fileNameBase: string;
  sections: ExportSection[];
}

export function slugifyFileName(raw: string, fallback = 'understandme-result'): string {
  const cleaned = (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return cleaned || fallback;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportDocToPlainText(doc: ExportDocument): string {
  const lines: string[] = [doc.title.trim()];
  if (doc.subtitle?.trim()) {
    lines.push(doc.subtitle.trim());
  }
  lines.push('');

  for (const section of doc.sections) {
    if (section.type === 'heading') {
      lines.push('');
      lines.push(section.text.trim().toUpperCase());
      lines.push('-'.repeat(Math.min(Math.max(section.text.trim().length, 4), 48)));
    } else if (section.type === 'paragraph') {
      if (section.text.trim()) {
        lines.push(section.text.trim());
        lines.push('');
      }
    } else if (section.type === 'bullets') {
      for (const item of section.items) {
        if (item.trim()) lines.push(`• ${item.trim()}`);
      }
      lines.push('');
    } else if (section.type === 'numbered') {
      section.items.forEach((item, idx) => {
        if (item.trim()) lines.push(`${idx + 1}. ${item.trim()}`);
      });
      lines.push('');
    } else if (section.type === 'table') {
      lines.push(section.headers.join(' | '));
      lines.push(section.headers.map(() => '---').join(' | '));
      for (const row of section.rows) {
        lines.push(row.map((cell) => cell.replace(/\s+/g, ' ').trim()).join(' | '));
      }
      lines.push('');
    }
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function exportToTxt(doc: ExportDocument) {
  const text = exportDocToPlainText(doc);
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  triggerBlobDownload(blob, `${slugifyFileName(doc.fileNameBase)}.txt`);
}

export function exportToPdf(doc: ExportDocument) {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const marginX = 46;
  const maxWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 52;
  let y = 54;

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      pdf.addPage();
      y = 50;
    }
  };

  // Header accent strip
  pdf.setFillColor(37, 99, 235);
  pdf.rect(0, 0, pageWidth, 8, 'F');

  // Title
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  pdf.setTextColor(15, 23, 42);
  const titleLines = pdf.splitTextToSize(doc.title, maxWidth);
  for (const line of titleLines) {
    ensureSpace(24);
    pdf.text(line, marginX, y);
    y += 22;
  }

  if (doc.subtitle?.trim()) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.setTextColor(100, 116, 139);
    const subLines = pdf.splitTextToSize(doc.subtitle.trim(), maxWidth);
    for (const line of subLines) {
      ensureSpace(14);
      pdf.text(line, marginX, y);
      y += 14;
    }
  }

  y += 6;
  pdf.setDrawColor(226, 232, 240);
  pdf.setLineWidth(1);
  pdf.line(marginX, y, pageWidth - marginX, y);
  y += 16;

  for (const section of doc.sections) {
    if (section.type === 'heading') {
      ensureSpace(30);
      y += section.level === 1 ? 10 : 6;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(section.level === 1 ? 13 : 11.5);
      pdf.setTextColor(30, 58, 138);
      const hLines = pdf.splitTextToSize(section.text, maxWidth);
      for (const line of hLines) {
        ensureSpace(18);
        pdf.text(line, marginX, y);
        y += 16;
      }
      y += 2;
    } else if (section.type === 'paragraph') {
      if (!section.text.trim()) continue;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10.5);
      pdf.setTextColor(51, 65, 85);
      const lines = pdf.splitTextToSize(section.text.trim(), maxWidth);
      for (const line of lines) {
        ensureSpace(15);
        pdf.text(line, marginX, y);
        y += 14.5;
      }
      y += 6;
    } else if (section.type === 'bullets' || section.type === 'numbered') {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10.2);
      pdf.setTextColor(51, 65, 85);
      section.items.forEach((item, idx) => {
        if (!item.trim()) return;
        const prefix = section.type === 'bullets' ? '• ' : `${idx + 1}. `;
        const wrapped = pdf.splitTextToSize(item.trim(), maxWidth - 16);
        ensureSpace(wrapped.length * 14 + 4);
        pdf.text(prefix, marginX + 2, y);
        for (const line of wrapped) {
          ensureSpace(14);
          pdf.text(line, marginX + 16, y);
          y += 14;
        }
        y += 3;
      });
      y += 4;
    } else if (section.type === 'table' && section.headers.length > 0) {
      const colCount = section.headers.length;
      const colWidth = maxWidth / colCount;
      const pad = 6;

      // Header row
      const headerWrapped = section.headers.map((h) =>
        pdf.splitTextToSize(h, colWidth - pad * 2),
      );
      const headerLinesMax = Math.max(...headerWrapped.map((c) => c.length), 1);
      const headerHeight = headerLinesMax * 12 + pad * 2;
      ensureSpace(headerHeight + 20);
      pdf.setFillColor(241, 245, 249);
      pdf.rect(marginX, y - 10, maxWidth, headerHeight, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(15, 23, 42);
      headerWrapped.forEach((lines, colIdx) => {
        pdf.text(lines, marginX + colIdx * colWidth + pad, y + 2);
      });
      y += headerHeight - 8;

      // Body rows
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9.2);
      pdf.setTextColor(51, 65, 85);
      for (const row of section.rows) {
        const cellWrapped = section.headers.map((_, colIdx) =>
          pdf.splitTextToSize(String(row[colIdx] ?? ''), colWidth - pad * 2),
        );
        const maxLines = Math.max(...cellWrapped.map((c) => c.length), 1);
        const rowHeight = maxLines * 12 + pad * 2;
        ensureSpace(rowHeight + 4);
        pdf.setDrawColor(226, 232, 240);
        pdf.rect(marginX, y - 8, maxWidth, rowHeight, 'S');
        cellWrapped.forEach((lines, colIdx) => {
          pdf.text(lines, marginX + colIdx * colWidth + pad, y + 4);
        });
        y += rowHeight;
      }
      y += 10;
    }
  }

  // Footer page numbers
  const totalPages = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(148, 163, 184);
    pdf.text(
      `Generated with UnderstandMe  ·  Page ${p} of ${totalPages}`,
      marginX,
      pageHeight - 24,
    );
  }

  pdf.save(`${slugifyFileName(doc.fileNameBase)}.pdf`);
}

export async function exportToDocx(doc: ExportDocument) {
  const children: Array<Paragraph | Table> = [];

  children.push(
    new Paragraph({
      text: doc.title,
      heading: HeadingLevel.TITLE,
      spacing: { after: 120 },
    }),
  );

  if (doc.subtitle?.trim()) {
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: doc.subtitle.trim(),
            color: '64748B',
            size: 20,
          }),
        ],
        spacing: { after: 240 },
      }),
    );
  }

  for (const section of doc.sections) {
    if (section.type === 'heading') {
      children.push(
        new Paragraph({
          text: section.text,
          heading: section.level === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2,
          spacing: { before: 220, after: 100 },
        }),
      );
    } else if (section.type === 'paragraph') {
      if (!section.text.trim()) continue;
      children.push(
        new Paragraph({
          children: [new TextRun({ text: section.text.trim(), size: 22 })],
          spacing: { after: 120 },
        }),
      );
    } else if (section.type === 'bullets') {
      for (const item of section.items) {
        if (!item.trim()) continue;
        children.push(
          new Paragraph({
            text: item.trim(),
            bullet: { level: 0 },
            spacing: { after: 60 },
          }),
        );
      }
    } else if (section.type === 'numbered') {
      section.items.forEach((item, idx) => {
        if (!item.trim()) return;
        children.push(
          new Paragraph({
            children: [
              new TextRun({ text: `${idx + 1}. `, bold: true, size: 22 }),
              new TextRun({ text: item.trim(), size: 22 }),
            ],
            spacing: { after: 60 },
          }),
        );
      });
    } else if (section.type === 'table' && section.headers.length > 0) {
      const colPercent = Math.floor(100 / section.headers.length);
      const border = {
        style: BorderStyle.SINGLE,
        size: 1,
        color: 'CBD5E1',
      };
      const tableBorders = {
        top: border,
        bottom: border,
        left: border,
        right: border,
        insideHorizontal: border,
        insideVertical: border,
      };

      const headerRow = new TableRow({
        tableHeader: true,
        children: section.headers.map(
          (header) =>
            new TableCell({
              width: { size: colPercent, type: WidthType.PERCENTAGE },
              shading: { fill: 'F1F5F9' },
              children: [
                new Paragraph({
                  children: [new TextRun({ text: header, bold: true, size: 20 })],
                }),
              ],
            }),
        ),
      });

      const bodyRows = section.rows.map(
        (row) =>
          new TableRow({
            children: section.headers.map(
              (_, colIdx) =>
                new TableCell({
                  width: { size: colPercent, type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({
                      children: [new TextRun({ text: String(row[colIdx] ?? ''), size: 20 })],
                    }),
                  ],
                }),
            ),
          }),
      );

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: tableBorders,
          rows: [headerRow, ...bodyRows],
        }),
      );
      children.push(new Paragraph({ text: '', spacing: { after: 120 } }));
    }
  }

  const wordDoc = new Document({
    creator: 'UnderstandMe',
    title: doc.title,
    sections: [{ children }],
  });

  const blob = await Packer.toBlob(wordDoc);
  triggerBlobDownload(blob, `${slugifyFileName(doc.fileNameBase)}.docx`);
}

// ---------- Converters for Every UnderstandMe Tool ----------

export function explanationToExportDoc(
  result: ExplanationResult,
  language?: string,
): ExportDocument {
  const sections: ExportSection[] = [
    { type: 'heading', text: 'Summary', level: 1 },
    { type: 'paragraph', text: result.summary },
    { type: 'heading', text: 'Simple Explanation', level: 1 },
    { type: 'paragraph', text: result.explanation },
  ];

  if (result.keyFacts && result.keyFacts.length > 0) {
    sections.push({ type: 'heading', text: 'Key Facts', level: 1 });
    sections.push({
      type: 'table',
      headers: ['Detail', 'Value'],
      rows: result.keyFacts.map((f) => [f.label, f.value]),
    });
  }

  if (result.importantPoints?.length) {
    sections.push({ type: 'heading', text: 'Important Points', level: 1 });
    sections.push({ type: 'bullets', items: result.importantPoints });
  }

  if (result.stepByStep?.length) {
    sections.push({ type: 'heading', text: 'Step-by-Step Breakdown', level: 1 });
    sections.push({
      type: 'numbered',
      items: result.stepByStep.map((s) => `${s.title}: ${s.detail}`),
    });
  }

  if (result.terminology?.length) {
    sections.push({ type: 'heading', text: 'Glossary & Difficult Terms', level: 1 });
    sections.push({
      type: 'table',
      headers: ['Term', 'Meaning', 'Example'],
      rows: result.terminology.map((t) => [t.term, t.meaning, t.example || '']),
    });
  }

  if (result.qa?.length) {
    sections.push({ type: 'heading', text: 'Questions & Answers', level: 1 });
    result.qa.forEach((item) => {
      sections.push({ type: 'heading', text: item.question, level: 2 });
      sections.push({ type: 'paragraph', text: item.answer });
    });
  }

  if (result.uncertaintyNotes?.trim()) {
    sections.push({ type: 'heading', text: 'Missing or Unclear Information', level: 1 });
    sections.push({ type: 'paragraph', text: result.uncertaintyNotes });
  }

  return {
    title: result.title || 'UnderstandMe Explanation',
    subtitle: language ? `UnderstandMe Explanation · Language: ${language}` : 'UnderstandMe Explanation',
    fileNameBase: result.title || 'understandme-explanation',
    sections,
  };
}

export function quizToExportDoc(quiz: QuizResponse, language?: string): ExportDocument {
  const sections: ExportSection[] = [
    { type: 'heading', text: 'Questions', level: 1 },
  ];

  quiz.questions.forEach((q, idx) => {
    sections.push({
      type: 'heading',
      text: `${idx + 1}. ${q.question}`,
      level: 2,
    });
    if (q.options?.length) {
      sections.push({ type: 'bullets', items: q.options });
    }
    sections.push({
      type: 'paragraph',
      text: `Correct Answer: ${q.correctAnswer}\nExplanation: ${q.explanation}`,
    });
  });

  return {
    title: quiz.title || 'UnderstandMe Quiz',
    subtitle: `UnderstandMe Quiz · ${quiz.questions.length} Questions${language ? ` · ${language}` : ''}`,
    fileNameBase: quiz.title || 'understandme-quiz',
    sections,
  };
}

export function presentationToExportDoc(deck: PresentationDeck, language?: string): ExportDocument {
  const sections: ExportSection[] = [];
  if (deck.subtitle) {
    sections.push({ type: 'paragraph', text: deck.subtitle });
  }
  deck.slides.forEach((s) => {
    sections.push({ type: 'heading', text: `Slide ${s.slideNumber}: ${s.title}`, level: 1 });
    if (s.bullets?.length) {
      sections.push({ type: 'bullets', items: s.bullets });
    }
    if (s.speakerNotes?.trim()) {
      sections.push({ type: 'paragraph', text: `Speaker Notes: ${s.speakerNotes}` });
    }
  });
  return {
    title: deck.deckTitle || 'Presentation Outline',
    subtitle: `UnderstandMe Presentation${language ? ` · ${language}` : ''}`,
    fileNameBase: deck.deckTitle || 'understandme-presentation',
    sections,
  };
}

export function resumeToExportDoc(
  analysis: ResumeAnalysis,
  title = 'Resume Review',
  language?: string,
): ExportDocument {
  const sections: ExportSection[] = [
    { type: 'heading', text: 'Overall Summary', level: 1 },
    { type: 'paragraph', text: analysis.summary },
  ];
  if (analysis.strengths?.length) {
    sections.push({ type: 'heading', text: 'Key Strengths', level: 1 });
    sections.push({ type: 'bullets', items: analysis.strengths });
  }
  if (analysis.improvements?.length) {
    sections.push({ type: 'heading', text: 'Suggested Improvements', level: 1 });
    sections.push({
      type: 'table',
      headers: ['Area', 'Suggestion', 'Example Rewrite'],
      rows: analysis.improvements.map((i) => [i.area, i.suggestion, i.exampleRewrite]),
    });
  }
  if (analysis.interviewQuestions?.length) {
    sections.push({ type: 'heading', text: 'Practice Interview Questions', level: 1 });
    sections.push({
      type: 'table',
      headers: ['Question', 'Why It Is Asked'],
      rows: analysis.interviewQuestions.map((q) => [q.question, q.whyAsked]),
    });
  }
  if (analysis.missingDetailsToConsider?.length) {
    sections.push({ type: 'heading', text: 'Details You May Want to Add', level: 1 });
    sections.push({ type: 'bullets', items: analysis.missingDetailsToConsider });
  }
  return {
    title,
    subtitle: `UnderstandMe Resume Helper${language ? ` · ${language}` : ''}`,
    fileNameBase: title,
    sections,
  };
}

export function comparisonToExportDoc(
  comparison: ComparisonResult,
  title = 'Document Comparison',
  language?: string,
): ExportDocument {
  const sections: ExportSection[] = [
    { type: 'heading', text: 'Overview', level: 1 },
    { type: 'paragraph', text: comparison.overview },
  ];
  if (comparison.importantChanges?.length) {
    sections.push({ type: 'heading', text: 'Most Important Changes', level: 1 });
    sections.push({ type: 'bullets', items: comparison.importantChanges });
  }
  if (comparison.differences?.length) {
    sections.push({ type: 'heading', text: 'Side-by-Side Differences', level: 1 });
    sections.push({
      type: 'table',
      headers: ['Topic', 'Document A', 'Document B'],
      rows: comparison.differences.map((d) => [d.topic, d.documentA, d.documentB]),
    });
  }
  if (comparison.changedSections?.length) {
    sections.push({ type: 'heading', text: 'Changed Sections', level: 1 });
    sections.push({
      type: 'table',
      headers: ['Section', 'Summary of Change'],
      rows: comparison.changedSections.map((c) => [c.section, c.changeSummary]),
    });
  }
  if (comparison.commonPoints?.length) {
    sections.push({ type: 'heading', text: 'What Both Documents Share', level: 1 });
    sections.push({ type: 'bullets', items: comparison.commonPoints });
  }
  return {
    title,
    subtitle: `UnderstandMe Comparison${language ? ` · ${language}` : ''}`,
    fileNameBase: title,
    sections,
  };
}

export function mindMapToExportDoc(mindMap: MindMapData, language?: string): ExportDocument {
  const sections: ExportSection[] = [
    { type: 'heading', text: 'Summary', level: 1 },
    { type: 'paragraph', text: mindMap.summary },
    { type: 'heading', text: 'Branches & Ideas', level: 1 },
  ];
  mindMap.branches.forEach((b) => {
    sections.push({ type: 'heading', text: b.title, level: 2 });
    if (b.note) sections.push({ type: 'paragraph', text: b.note });
    if (b.children?.length) sections.push({ type: 'bullets', items: b.children });
  });
  return {
    title: mindMap.centralTopic || 'Mind Map',
    subtitle: `UnderstandMe Mind Map${language ? ` · ${language}` : ''}`,
    fileNameBase: `${mindMap.centralTopic || 'mind-map'}-outline`,
    sections,
  };
}

export function videoToExportDoc(video: VideoResult, language?: string): ExportDocument {
  const sections: ExportSection[] = [
    { type: 'heading', text: 'Summary', level: 1 },
    { type: 'paragraph', text: video.summary },
  ];
  if (video.topics?.length) {
    sections.push({ type: 'heading', text: 'Topics Covered', level: 1 });
    sections.push({ type: 'bullets', items: video.topics });
  }
  if (video.keyPoints?.length) {
    sections.push({ type: 'heading', text: 'Key Points', level: 1 });
    sections.push({ type: 'bullets', items: video.keyPoints });
  }
  if (video.timestamps?.length) {
    sections.push({ type: 'heading', text: 'Timestamps', level: 1 });
    sections.push({
      type: 'table',
      headers: ['Time', 'Topic'],
      rows: video.timestamps.map((t) => [t.time, t.topic]),
    });
  }
  if (video.notes?.trim()) {
    sections.push({ type: 'heading', text: 'Notes', level: 1 });
    sections.push({ type: 'paragraph', text: video.notes });
  }
  return {
    title: video.title || 'Video Explanation',
    subtitle: `UnderstandMe Video Explainer${language ? ` · ${language}` : ''}`,
    fileNameBase: video.title || 'understandme-video-notes',
    sections,
  };
}

export function websiteToExportDoc(site: WebsiteResult, language?: string): ExportDocument {
  const sections: ExportSection[] = [
    { type: 'heading', text: 'Summary', level: 1 },
    { type: 'paragraph', text: site.summary },
    { type: 'heading', text: 'Plain-Language Explanation', level: 1 },
    { type: 'paragraph', text: site.explanation },
  ];
  if (site.keyPoints?.length) {
    sections.push({ type: 'heading', text: 'Key Points', level: 1 });
    sections.push({ type: 'bullets', items: site.keyPoints });
  }
  if (site.difficultTerms?.length) {
    sections.push({ type: 'heading', text: 'Difficult Terms Explained', level: 1 });
    sections.push({
      type: 'table',
      headers: ['Term', 'Meaning'],
      rows: site.difficultTerms.map((t) => [t.term, t.meaning]),
    });
  }
  if (site.uncertaintyNotes?.trim()) {
    sections.push({ type: 'heading', text: 'Unclear or Missing Details', level: 1 });
    sections.push({ type: 'paragraph', text: site.uncertaintyNotes });
  }
  return {
    title: site.title || 'Website Explanation',
    subtitle: `Source: ${site.url}${language ? ` · ${language}` : ''}`,
    fileNameBase: site.title || 'understandme-website-summary',
    sections,
  };
}

export function formGuideToExportDoc(guide: FormGuideResult, language?: string): ExportDocument {
  const sections: ExportSection[] = [
    { type: 'heading', text: 'Purpose of This Form', level: 1 },
    { type: 'paragraph', text: guide.purpose },
  ];
  if (guide.fields?.length) {
    sections.push({ type: 'heading', text: 'Field-by-Field Guide', level: 1 });
    sections.push({
      type: 'table',
      headers: ['Field', 'Status', 'What to Enter', 'Helpful Tip'],
      rows: guide.fields.map((f) => [f.label, f.required, f.whatToEnter, f.tip]),
    });
  }
  if (guide.documentsYouMayNeed?.length) {
    sections.push({ type: 'heading', text: 'Documents You May Need', level: 1 });
    sections.push({ type: 'bullets', items: guide.documentsYouMayNeed });
  }
  if (guide.generalTips?.length) {
    sections.push({ type: 'heading', text: 'General Tips', level: 1 });
    sections.push({ type: 'bullets', items: guide.generalTips });
  }
  return {
    title: guide.formTitle || 'Form Guide',
    subtitle: `UnderstandMe Form Assistant${language ? ` · ${language}` : ''}`,
    fileNameBase: guide.formTitle || 'understandme-form-guide',
    sections,
  };
}

export function studyGuideToExportDoc(guide: StudyGuideResult, language?: string): ExportDocument {
  const sections: ExportSection[] = [
    { type: 'heading', text: 'Overview', level: 1 },
    { type: 'paragraph', text: guide.overview },
  ];
  if (guide.sections?.length) {
    guide.sections.forEach((sec, idx) => {
      sections.push({ type: 'heading', text: `${idx + 1}. ${sec.heading}`, level: 1 });
      sections.push({ type: 'paragraph', text: sec.explanation });
      if (sec.keyPoints?.length) {
        sections.push({ type: 'bullets', items: sec.keyPoints });
      }
    });
  }
  if (guide.keyConcepts?.length) {
    sections.push({ type: 'heading', text: 'Important Concepts', level: 1 });
    sections.push({
      type: 'table',
      headers: ['Concept', 'Simple Definition'],
      rows: guide.keyConcepts.map((c) => [c.term, c.definition]),
    });
  }
  if (guide.studyNotes?.length) {
    sections.push({ type: 'heading', text: 'Quick Study Notes', level: 1 });
    sections.push({ type: 'bullets', items: guide.studyNotes });
  }
  if (guide.quickSummary?.trim()) {
    sections.push({ type: 'heading', text: 'Recap Summary', level: 1 });
    sections.push({ type: 'paragraph', text: guide.quickSummary });
  }
  return {
    title: guide.title || 'Study Guide',
    subtitle: `UnderstandMe AI Study Mode${language ? ` · ${language}` : ''}`,
    fileNameBase: `${guide.title || 'study-guide'}-notes`,
    sections,
  };
}

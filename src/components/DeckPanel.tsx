import { useState } from 'react';
import { Download, ExternalLink, FileText, Image as ImageIcon } from 'lucide-react';

const EXPLAINER_PDF_URL = '/assets/aistudio/Kavach___explainer_deck__1__ade7ebf1.pdf';

const DECK_SLIDES = [
  {
    number: 1,
    title: '01. The Problem — Why Indian Families Need Kavach',
    caption: 'Fake KYC updates, bill-disconnection threats, digital arrest calls, and fake UPI collect requests hit elderly and first-time smartphone users hardest.',
    imageUrl: '/assets/deck/slide-1.png',
  },
  {
    number: 2,
    title: '02. The Solution — Forward Anything Suspicious, Get a Clear Answer',
    caption: 'Multimodal Gemini analysis across text, screenshots, PDFs, and call audio with voice explanations in Hindi, English, and regional languages.',
    imageUrl: '/assets/deck/slide-2.png',
  },
  {
    number: 3,
    title: '03. Sprint Plan & Impact — MVP Today, Room to Grow',
    caption: 'Built with the Gemini API, Google AI Studio, Firebase, and Cloud Run, with a roadmap toward WhatsApp bot and Android share-sheet protection.',
    imageUrl: '/assets/deck/slide-3.png',
  },
];

export function DeckPanel() {
  const [viewMode, setViewMode] = useState<'slides' | 'pdf'>('slides');

  return (
    <section className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <p className="text-xs font-semibold text-amber-700 mb-1">
              Project Overview · Slide Screenshots & Explainer PDF
            </p>
            <h2 className="text-2xl font-bold text-slate-900">
              Kavach — AI Scam Shield Explainer Deck
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setViewMode('slides')}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === 'slides'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                <span>Slide Screenshots</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('pdf')}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === 'pdf'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span>Embedded PDF</span>
              </button>
            </div>

            <a
              href={EXPLAINER_PDF_URL}
              download="Kavach-Explainer-Deck.pdf"
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Download PDF</span>
            </a>

            <a
              href={EXPLAINER_PDF_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Open PDF</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
          </div>
        </div>

        {viewMode === 'slides' ? (
          <div className="mt-6 space-y-8">
            {DECK_SLIDES.map((slide) => (
              <article key={slide.number} className="space-y-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{slide.title}</h3>
                  <p className="text-sm text-slate-600 mt-0.5">{slide.caption}</p>
                </div>
                <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-900">
                  <img
                    src={slide.imageUrl}
                    alt={slide.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-auto block"
                  />
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="mt-6">
            <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 h-[680px]">
              <object
                data={EXPLAINER_PDF_URL}
                type="application/pdf"
                aria-label="Kavach Explainer Deck PDF"
                className="w-full h-full block"
              >
                <div className="h-full flex flex-col items-center justify-center p-6 text-center text-sm text-slate-600">
                  <p className="mb-3">
                    Inline PDF preview is not supported on this browser—open or download the deck directly:
                  </p>
                  <a
                    href={EXPLAINER_PDF_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                  >
                    <span>Open Explainer Deck PDF</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>
                </div>
              </object>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

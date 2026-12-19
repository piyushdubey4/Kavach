import { useState } from 'react';
import { ArrowRight, ExternalLink, FileText, Image as ImageIcon, MessageSquareText } from 'lucide-react';
import { SCAM_SAMPLES } from '../shared/samples';
import type { ScamSample } from '../shared/types';

interface SamplesPanelProps {
  onTrySample: (sample: ScamSample) => void;
}

type SampleFilter = 'all' | 'image' | 'pdf' | 'text';

export function SamplesPanel({ onTrySample }: SamplesPanelProps) {
  const [filter, setFilter] = useState<SampleFilter>('all');

  const filteredSamples =
    filter === 'all' ? SCAM_SAMPLES : SCAM_SAMPLES.filter((s) => s.inputType === filter);

  return (
    <section className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Multimodal Scam Test Set (Screenshots, PDFs & Messages)
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Test realistic Indian UPI/KYC screenshots, fake Digital Arrest PDF notices, and SMS/call transcripts in one tap.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'image', label: 'Screenshots' },
                { id: 'pdf', label: 'PDFs' },
                { id: 'text', label: 'Messages' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 divide-y divide-slate-100 border-t border-slate-100">
          {filteredSamples.map((sample) => {
            const verdictColor =
              sample.expectedVerdict === 'Scam'
                ? 'text-red-700'
                : sample.expectedVerdict === 'Suspicious'
                  ? 'text-amber-700'
                  : 'text-emerald-700';

            const TypeIcon =
              sample.inputType === 'image'
                ? ImageIcon
                : sample.inputType === 'pdf'
                  ? FileText
                  : MessageSquareText;

            const typeLabel =
              sample.inputType === 'image'
                ? 'Screenshot'
                : sample.inputType === 'pdf'
                  ? 'PDF Document'
                  : 'Text / Transcript';

            return (
              <div
                key={sample.id}
                className="py-5 flex flex-col md:flex-row md:items-center justify-between gap-5"
              >
                <div className="flex items-start gap-4 min-w-0">
                  {sample.inputType === 'image' && sample.assetUrl && (
                    <a
                      href={sample.assetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 w-20 h-28 rounded-xl overflow-hidden border border-slate-200 bg-slate-50 block"
                      title={`View ${sample.title}`}
                    >
                      <img
                        src={sample.assetUrl}
                        alt={sample.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover object-top"
                      />
                    </a>
                  )}

                  {sample.inputType === 'pdf' && sample.assetUrl && (
                    <a
                      href={sample.assetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 w-20 h-24 rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center text-slate-700 hover:bg-slate-100 transition-colors"
                      title={`Preview ${sample.title}`}
                    >
                      <FileText className="w-7 h-7 text-red-700 mb-1" />
                      <span className="text-[11px] font-mono font-semibold">PDF</span>
                    </a>
                  )}

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                      <span className="inline-flex items-center gap-1 text-slate-700">
                        <TypeIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{typeLabel}</span>
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className={verdictColor}>Expected: {sample.expectedVerdict}</span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="text-slate-600">{sample.category}</span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-1">{sample.title}</h3>
                    <p className="text-sm text-slate-600 mt-0.5">{sample.description}</p>

                    {sample.inputType === 'text' ? (
                      <p className="text-xs font-mono text-slate-500 mt-2 line-clamp-2">
                        {sample.content}
                      </p>
                    ) : (
                      sample.assetUrl && (
                        <a
                          href={sample.assetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 hover:underline mt-2"
                        >
                          <span>Preview {sample.fileName || typeLabel}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      )
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onTrySample(sample)}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>
                    {sample.inputType === 'image'
                      ? 'Check screenshot'
                      : sample.inputType === 'pdf'
                        ? 'Check PDF'
                        : 'Check message'}
                  </span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

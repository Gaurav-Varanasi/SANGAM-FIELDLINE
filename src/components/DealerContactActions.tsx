import { Phone } from 'lucide-react';
import { buildCallHref, buildWhatsAppHref } from '../utils/contactLinks';

interface DealerContactActionsProps {
  dealerName: string;
  phone: string;
  variant?: 'icon' | 'button';
}

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M20.5 11.7a8.5 8.5 0 0 1-12.5 7.5L3.5 20.5l1.3-4.3A8.5 8.5 0 1 1 20.5 11.7Z" />
      <path d="M9.4 8.7c-.2-.5-.4-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.2 5 4.3 2.5 1 3 .8 3.5.7.5-.1 1.7-.7 1.9-1.4.2-.7.2-1.2.2-1.4-.1-.1-.3-.2-.6-.4l-1.8-.9c-.2-.1-.4-.1-.6.1-.2.2-.7.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.2-.4-2.3-1.4-.8-.8-1.4-1.7-1.6-2-.2-.3 0-.4.1-.6l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.8-2Z" />
    </svg>
  );
}

export function DealerContactActions({
  dealerName,
  phone,
  variant = 'icon',
}: DealerContactActionsProps) {
  const callHref = buildCallHref(phone);
  const whatsAppHref = buildWhatsAppHref(phone);

  if (!callHref && !whatsAppHref) {
    return null;
  }

  if (variant === 'button') {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {callHref && (
          <a
            href={callHref}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Call ${dealerName}`}
            title={`Call ${phone}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Phone className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
            <span>Call</span>
          </a>
        )}
        {whatsAppHref && (
          <a
            href={whatsAppHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            aria-label={`WhatsApp ${dealerName}`}
            title={`WhatsApp ${phone}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50/50 border border-emerald-200 rounded-lg hover:border-emerald-400 hover:bg-emerald-50 transition-colors whitespace-nowrap shrink-0"
          >
            <WhatsAppIcon className="w-3.5 h-3.5 text-emerald-700" />
            <span>WhatsApp</span>
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-1.5 shrink-0">
      {callHref && (
        <a
          href={callHref}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Call ${dealerName}`}
          title={`Call ${phone}`}
          className="inline-flex items-center justify-center w-8 h-8 text-slate-700 bg-white border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-900 hover:bg-slate-50 transition-colors shrink-0"
        >
          <Phone className="w-3.5 h-3.5" aria-hidden="true" />
        </a>
      )}
      {whatsAppHref && (
        <a
          href={whatsAppHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          aria-label={`WhatsApp ${dealerName}`}
          title={`WhatsApp ${phone}`}
          className="inline-flex items-center justify-center w-8 h-8 text-emerald-700 bg-emerald-50/40 border border-emerald-200 rounded-md hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800 transition-colors shrink-0"
        >
          <WhatsAppIcon className="w-4 h-4" />
        </a>
      )}
    </div>
  );
}

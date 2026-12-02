import type { BrandingSettings } from '../types/smm';
import { sanitizeSupportLink } from '../lib/branding';

interface FloatingSupportWidgetProps {
  branding: BrandingSettings;
}

export function FloatingSupportWidget({ branding }: FloatingSupportWidgetProps) {
  const whatsappHref = sanitizeSupportLink(branding.whatsappUrl, 'whatsapp');
  const telegramHref = sanitizeSupportLink(branding.telegramUrl, 'telegram');

  if (!whatsappHref && !telegramHref) {
    return null;
  }

  return (
    <div
      className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3 pointer-events-none"
      aria-label="Live support links"
    >
      {telegramHref && (
        <a
          href={telegramHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Contact us on Telegram"
          title="Telegram Support"
          className="pointer-events-auto group flex items-center gap-2.5 pl-3.5 pr-3.5 py-2.5 sm:pl-3 sm:pr-3 sm:py-3 rounded-full bg-[#229ED9] hover:bg-[#1E8EC4] text-white shadow-lg shadow-sky-500/30 ring-1 ring-white/20 transition-all duration-200 hover:scale-105 active:scale-95"
        >
          <span className="hidden sm:inline-block max-w-0 overflow-hidden whitespace-nowrap text-xs font-semibold tracking-wide transition-all duration-200 group-hover:max-w-[110px] group-hover:pr-1">
            Telegram
          </span>
          <svg
            viewBox="0 0 24 24"
            fill="currentColor"
            className="w-6 h-6 shrink-0"
            aria-hidden="true"
          >
            <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
          </svg>
        </a>
      )}

      {whatsappHref && (
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Chat with us on WhatsApp"
          title="WhatsApp Support"
          className="pointer-events-auto group flex items-center gap-2.5 pl-3.5 pr-3.5 py-2.5 sm:pl-3 sm:pr-3 sm:py-3 rounded-full bg-[#25D366] hover:bg-[#1EBE5D] text-white shadow-lg shadow-emerald-500/30 ring-1 ring-white/20 transition-all duration-200 hover:scale-105 active:scale-95"
        >
          <span className="hidden sm:inline-block max-w-0 overflow-hidden whitespace-nowrap text-xs font-semibold tracking-wide transition-all duration-200 group-hover:max-w-[110px] group-hover:pr-1">
            WhatsApp
          </span>
          <svg
            viewBox="0 0 24 24"
            fill="currentColor"
            className="w-6 h-6 shrink-0"
            aria-hidden="true"
          >
            <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.582 2.128 2.182-.573c.978.58 1.911.928 3.145.929 3.178 0 5.767-2.587 5.768-5.766.001-3.187-2.575-5.77-5.764-5.771zm3.392 8.244c-.144.405-.837.774-1.17.824-.299.045-.677.063-1.092-.069-.252-.08-.575-.187-.988-.365-1.739-.751-2.874-2.502-2.961-2.617-.087-.116-.708-.94-.708-1.793s.448-1.273.607-1.446c.159-.173.346-.217.462-.217l.332.006c.106.005.249-.04.39.298.144.347.491 1.2.534 1.287.043.087.072.188.014.304-.058.116-.087.188-.173.289l-.26.304c-.087.086-.177.18-.076.354.101.174.449.741.964 1.201.662.591 1.221.774 1.394.86s.274.072.376-.043c.101-.116.433-.506.549-.68.116-.173.231-.145.39-.087s1.011.477 1.184.564.289.13.332.202c.045.072.045.419-.1.824zm-3.423-14.416c-6.627 0-12 5.373-12 12s5.373 12 12 12 12-5.373 12-12-5.373-12-12-12zm.029 18.88c-1.161 0-2.305-.292-3.318-.844l-3.677.964.984-3.595c-.607-1.052-.927-2.246-.926-3.468.001-3.825 3.113-6.937 6.937-6.937 1.856.001 3.598.723 4.907 2.034 1.31 1.311 2.031 3.054 2.03 4.908-.001 3.825-3.113 6.938-6.937 6.938z" />
          </svg>
        </a>
      )}
    </div>
  );
}

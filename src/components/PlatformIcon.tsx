import type { PlatformKey } from '../types/smm';

interface PlatformIconProps {
  platform: PlatformKey | 'all';
  className?: string;
}

export function PlatformIcon({ platform, className = 'w-4 h-4' }: PlatformIconProps) {
  switch (platform) {
    case 'all':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
          <rect x="2.5" y="2.5" width="19" height="19" rx="5" />
          <circle cx="12" cy="12" r="4.2" />
          <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.91h2.54V9.85c0-2.52 1.49-3.91 3.78-3.91 1.1 0 2.24.2 2.24.2v2.47h-1.26c-1.24 0-1.63.78-1.63 1.57v1.88h2.78l-.44 2.91h-2.34V22c4.78-.76 8.43-4.92 8.43-9.94Z" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z" />
        </svg>
      );
    case 'twitter':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M18.9 2H22l-6.8 7.8L23 22h-6.2l-4.8-6.4L6.4 22H3.3l7.3-8.3L1 2h6.3l4.4 5.8L18.9 2Zm-1.1 18h1.7L6.3 3.9H4.5L17.8 20Z" />
        </svg>
      );
    case 'spotify':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm4.6 14.4a.75.75 0 0 1-1.03.25c-2.82-1.72-6.37-2.11-10.55-1.16a.75.75 0 0 1-.34-1.46c4.58-1.04 8.5-.6 11.67 1.34a.75.75 0 0 1 .25 1.03Zm1.22-2.73a.94.94 0 0 1-1.29.31c-3.23-1.98-8.15-2.56-11.97-1.4a.94.94 0 1 1-.54-1.8c4.36-1.32 9.78-.68 13.49 1.6a.94.94 0 0 1 .31 1.29Zm.11-2.84C14.06 8.53 7.66 8.32 3.97 9.44a1.12 1.12 0 1 1-.65-2.15c4.24-1.28 11.3-1.04 15.77 1.61a1.12 1.12 0 1 1-1.16 1.93Z" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1 0-5.78c.3 0 .59.05.87.13V9.01a6.3 6.3 0 0 0-.87-.06 6.34 6.34 0 0 0 0 12.68 6.34 6.34 0 0 0 6.34-6.34V8.81a8.26 8.26 0 0 0 4.76 1.5V6.86c-.34 0-.68-.06-1-.17Z" />
        </svg>
      );
    case 'telegram':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M21.9 3.6a1.4 1.4 0 0 0-1.5-.2L2.6 10.3a1.2 1.2 0 0 0 .1 2.3l4.6 1.4 1.8 5.6a1.1 1.1 0 0 0 1.9.4l2.6-2.7 4.7 3.4a1.3 1.3 0 0 0 2-.8l3-14.7a1.4 1.4 0 0 0-1.4-1.6ZM9.3 13.7l8.2-5.1-6.5 6.4-.3 3.2-1.4-4.5Z" />
        </svg>
      );
    case 'linkedin':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14ZM8.3 18.3v-7.8H5.7v7.8h2.6ZM7 9.4a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm11.3 8.9v-4.3c0-2.3-1.2-3.4-2.9-3.4-1.3 0-1.9.7-2.2 1.3v-1.1h-2.6v7.5h2.6v-4.1c0-1.1.2-2.1 1.5-2.1s1.3 1.2 1.3 2.2v4h2.3Z" />
        </svg>
      );
    case 'discord':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.3a18.2 18.2 0 0 0-5.6 0L8.6 3a19.7 19.7 0 0 0-4.9 1.4C.6 9.1-.2 13.6.2 18.1a19.9 19.9 0 0 0 6 3l1.3-2.1a13 13 0 0 1-2-.9l.5-.4a14.2 14.2 0 0 0 12 0l.5.4a13 13 0 0 1-2 .9l1.3 2.1a19.9 19.9 0 0 0 6-3c.5-5.2-.8-9.7-3.5-13.7ZM8.5 15.3c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4Zm7 0c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4Z" />
        </svg>
      );
    case 'threads':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" />
          <path d="M15.2 12.2c0 2-1.3 3.3-3.2 3.3-1.8 0-3-1.2-3-2.8 0-1.7 1.3-2.7 3.2-2.7 1.2 0 2.2.3 3 .9m0-1.4c-.3-2.2-1.6-3.5-3.7-3.5-1.8 0-3.1.8-3.7 2.2m7.4 1.3v3.5c0 1.2.6 2 1.5 2 1.4 0 2.4-1.4 2.4-3.7" strokeLinecap="round" />
        </svg>
      );
    case 'whatsapp':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.6 14.1c-.2.7-1.4 1.3-1.9 1.4-.5.1-1.1.1-1.8-.1a14 14 0 0 1-6.5-5.6c-.7-1-1.4-2.4-1.3-3.5 0-.8.4-1.5.9-1.9.3-.2.6-.3.9-.3h.6c.2 0 .5 0 .7.6l.9 2.2c.1.2.1.5 0 .7l-.5.7c-.2.2-.3.4-.1.7.4.7 1.5 2.3 3.2 3 .3.1.5.1.7-.1l.8-.9c.2-.2.5-.3.8-.2l2.1 1c.3.1.5.3.5.5 0 .3 0 1-.2 1.8Z" />
        </svg>
      );
    case 'snapchat':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 2.5c-3.2 0-5.4 2.3-5.4 5.7 0 .8.1 1.7.2 2.2-.3.2-.7.2-1 .1-.4-.1-.8-.3-1.1-.3-.6 0-1 .4-1 .9 0 .6.6 1 1.4 1.3.7.3 1.2.5 1.3.9.1.4-.5 1.5-1.6 2.4-.9.7-2 1.2-2.7 1.4-.4.1-.6.4-.6.8 0 .6.9 1 2.2 1.2.2.1.4.4.5.9.1.4.3.7.8.7.4 0 .9-.2 1.7-.2.9 0 1.7.3 2.7.9.9.5 1.8.8 2.6.8s1.7-.3 2.6-.8c1-.6 1.8-.9 2.7-.9.8 0 1.3.2 1.7.2.5 0 .7-.3.8-.7.1-.5.3-.8.5-.9 1.3-.2 2.2-.6 2.2-1.2 0-.4-.2-.7-.6-.8-.7-.2-1.8-.7-2.7-1.4-1.1-.9-1.7-2-1.6-2.4.1-.4.6-.6 1.3-.9.8-.3 1.4-.7 1.4-1.3 0-.5-.4-.9-1-.9-.3 0-.7.2-1.1.3-.3.1-.7.1-1-.1.1-.5.2-1.4.2-2.2 0-3.4-2.2-5.7-5.4-5.7Z" />
        </svg>
      );
    case 'twitch':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M4.3 2 2 6.3V20h5.2v2h3.1l2.1-2h4.2L22 14.6V2H4.3Zm15.6 11.5-3.1 3.1h-5.2l-2.6 2.6v-2.6H5.4V4.1h14.5v9.4ZM15.2 7.2h2.1v5.2h-2.1V7.2Zm-4.7 0h2.1v5.2h-2.1V7.2Z" />
        </svg>
      );
    case 'pinterest':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 2a10 10 0 0 0-3.6 19.3c-.1-.8-.1-2 .1-2.9l1.3-5.4s-.3-.7-.3-1.7c0-1.6.9-2.8 2.1-2.8 1 0 1.5.7 1.5 1.6 0 1-.6 2.5-1 3.8-.3 1.1.6 2 1.7 2 2 0 3.5-2.1 3.5-5.1 0-2.7-1.9-4.5-4.7-4.5-3.2 0-5.1 2.4-5.1 4.9 0 1 .4 2 .8 2.6.1.1.1.2.1.3l-.3 1.3c0 .2-.2.2-.3.1-1.3-.6-2.1-2.5-2.1-4.1 0-3.3 2.4-6.4 7-6.4 3.7 0 6.5 2.6 6.5 6.1 0 3.7-2.3 6.6-5.5 6.6-1.1 0-2.1-.6-2.4-1.2l-.7 2.5c-.2.9-.9 2.1-1.4 2.8A10 10 0 1 0 12 2Z" />
        </svg>
      );
    case 'soundcloud':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M11.5 8.5a4.8 4.8 0 0 1 8.8 1.9 3.1 3.1 0 0 1-.3 6.1h-8.5V8.5Zm-2 1.3h1v6.7h-1V9.8Zm-2 1h1v5.7h-1v-5.7Zm-2 1.5h1v4.2h-1v-4.2Zm-2 1.2h1v3h-1v-3Z" />
        </svg>
      );
    case 'reddit':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M22 12a2.2 2.2 0 0 0-3.7-1.6 10.6 10.6 0 0 0-5.5-1.7l1-4.3 3 .7a1.6 1.6 0 1 0 .2-1l-3.6-.8a.6.6 0 0 0-.7.4l-1.2 5a10.6 10.6 0 0 0-5.8 1.7A2.2 2.2 0 1 0 4.3 14c0 .2 0 .5.1.7 0 3.1 3.4 5.6 7.6 5.6s7.6-2.5 7.6-5.6c.1-.2.1-.5.1-.7a2.2 2.2 0 0 0 2.3-2ZM8.5 13.5a1.3 1.3 0 1 1 2.6 0 1.3 1.3 0 0 1-2.6 0Zm7 3.7a4.6 4.6 0 0 1-7 0 .5.5 0 0 1 .7-.7 3.6 3.6 0 0 0 5.6 0 .5.5 0 0 1 .7.7Zm-.3-2.4a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6Z" />
        </svg>
      );
    case 'website':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" />
          <path d="M2.5 12h19M12 2.5c2.6 2.8 4 6 4 9.5s-1.4 6.7-4 9.5c-2.6-2.8-4-6-4-9.5s1.4-6.7 4-9.5Z" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
          <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" strokeLinecap="round" />
        </svg>
      );
  }
}

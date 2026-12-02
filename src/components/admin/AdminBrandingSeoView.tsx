import React, { useEffect, useState } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import {
  Save,
  Upload,
  RotateCcw,
  Hash,
  Globe,
  Palette,
  Loader2,
  Search,
  Sparkles,
  MessageCircle,
  Send,
  X,
} from 'lucide-react';
import type { BrandingSettings } from '../../types/smm';
import { db } from '../../lib/firebase';
import {
  applyBrandingToDocument,
  compressImageFileToDataUrl,
  DEFAULT_BRANDING_SETTINGS,
  sanitizeOrderPrefix,
  sanitizeSafeImageSrc,
  sanitizeSupportLink,
  writeLocalBrandingCache,
} from '../../lib/branding';
import klorixLogoImg from '../../assets/klorix-logo.png';
import klorixIconImg from '../../assets/klorix-icon.png';

interface AdminBrandingSeoViewProps {
  branding: BrandingSettings;
  onBrandingSaved: (next: BrandingSettings) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function AdminBrandingSeoView({
  branding,
  onBrandingSaved,
  onToast,
}: AdminBrandingSeoViewProps) {
  const [siteName, setSiteName] = useState(branding.siteName);
  const [siteSubtitle, setSiteSubtitle] = useState(branding.siteSubtitle);
  const [logoUrl, setLogoUrl] = useState(branding.logoUrl);
  const [iconUrl, setIconUrl] = useState(branding.iconUrl);

  const [orderIdPrefix, setOrderIdPrefix] = useState(branding.orderIdPrefix);
  const [nextOrderNumber, setNextOrderNumber] = useState(String(branding.orderStartNumber || 100001));
  const [liveCounterLoaded, setLiveCounterLoaded] = useState(false);

  const [seoTitle, setSeoTitle] = useState(branding.seoTitle);
  const [seoDescription, setSeoDescription] = useState(branding.seoDescription);
  const [seoKeywords, setSeoKeywords] = useState(branding.seoKeywords);
  const [ogImageUrl, setOgImageUrl] = useState(branding.ogImageUrl);
  const [googleSiteVerification, setGoogleSiteVerification] = useState(
    branding.googleSiteVerification
  );
  const [whatsappUrl, setWhatsappUrl] = useState(branding.whatsappUrl || '');
  const [telegramUrl, setTelegramUrl] = useState(branding.telegramUrl || '');

  const [uploadingField, setUploadingField] = useState<'logo' | 'icon' | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSiteName(branding.siteName);
    setSiteSubtitle(branding.siteSubtitle);
    setLogoUrl(branding.logoUrl);
    setIconUrl(branding.iconUrl);
    setOrderIdPrefix(branding.orderIdPrefix);
    setSeoTitle(branding.seoTitle);
    setSeoDescription(branding.seoDescription);
    setSeoKeywords(branding.seoKeywords);
    setOgImageUrl(branding.ogImageUrl);
    setGoogleSiteVerification(branding.googleSiteVerification);
    setWhatsappUrl(branding.whatsappUrl || '');
    setTelegramUrl(branding.telegramUrl || '');
    if (!liveCounterLoaded) {
      setNextOrderNumber(String(branding.orderStartNumber || 100001));
    }
  }, [branding, liveCounterLoaded]);

  // Fetch the live atomic order counter so Admin always sees the exact next Order ID
  useEffect(() => {
    let active = true;
    getDoc(doc(db, 'settings', 'orderCounter'))
      .then((snap) => {
        if (!active) return;
        if (snap.exists()) {
          const val = Math.floor(Number(snap.data().nextNumber) || 0);
          if (val >= 1) {
            setNextOrderNumber(String(val));
            setLiveCounterLoaded(true);
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'logo' | 'icon'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadingField(target);
    try {
      const dataUrl =
        target === 'logo'
          ? await compressImageFileToDataUrl(file, 480, 140)
          : await compressImageFileToDataUrl(file, 160, 160);

      if (target === 'logo') {
        setLogoUrl(dataUrl);
      } else {
        setIconUrl(dataUrl);
      }
      onToast(
        'info',
        target === 'logo' ? 'Logo ready' : 'Favicon / Icon ready',
        'Click "Save Site & SEO Settings" below to publish it across the website.'
      );
    } catch (err) {
      onToast(
        'error',
        'Image upload failed',
        err instanceof Error ? err.message : 'Please select a valid PNG, JPG, or WebP image.'
      );
    } finally {
      setUploadingField(null);
    }
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();

    const parsedNextNum = Math.floor(Number(nextOrderNumber) || 0);
    if (parsedNextNum < 1 || parsedNextNum > 999_999_999) {
      onToast('error', 'Invalid starting order number', 'Enter a number between 1 and 999,999,999.');
      return;
    }

    const cleanLogo = logoUrl.trim() ? sanitizeSafeImageSrc(logoUrl) : '';
    const cleanIcon = iconUrl.trim() ? sanitizeSafeImageSrc(iconUrl) : '';
    const cleanOg = ogImageUrl.trim() ? sanitizeSafeImageSrc(ogImageUrl) : '';
    const cleanWhatsapp = whatsappUrl.trim() ? sanitizeSupportLink(whatsappUrl, 'whatsapp') : '';
    const cleanTelegram = telegramUrl.trim() ? sanitizeSupportLink(telegramUrl, 'telegram') : '';

    if (logoUrl.trim() && !cleanLogo) {
      onToast('error', 'Invalid Logo URL', 'Use an https:// URL or upload a PNG/JPG/WebP file.');
      return;
    }
    if (iconUrl.trim() && !cleanIcon) {
      onToast('error', 'Invalid Icon URL', 'Use an https:// URL or upload a PNG/JPG/WebP/ICO file.');
      return;
    }
    if (ogImageUrl.trim() && !cleanOg) {
      onToast('error', 'Invalid Social Share Image URL', 'Use an https:// image URL.');
      return;
    }
    if (whatsappUrl.trim() && !cleanWhatsapp) {
      onToast(
        'error',
        'Invalid WhatsApp Link or Number',
        'Enter a valid https://wa.me/... link or phone number (e.g. +8801712345678).'
      );
      return;
    }
    if (telegramUrl.trim() && !cleanTelegram) {
      onToast(
        'error',
        'Invalid Telegram Link or Username',
        'Enter a valid https://t.me/... link or username (e.g. @yourchannel).'
      );
      return;
    }

    setSaving(true);
    const nowIso = new Date().toISOString();
    const cleanPrefix = sanitizeOrderPrefix(orderIdPrefix);

    const payload: BrandingSettings = {
      siteName: siteName.trim().slice(0, 80) || DEFAULT_BRANDING_SETTINGS.siteName,
      siteSubtitle: siteSubtitle.trim().slice(0, 40),
      logoUrl: cleanLogo,
      iconUrl: cleanIcon,
      seoTitle: seoTitle.trim().slice(0, 120) || `${siteName.trim() || 'Klorix Panel'} - SMM Panel`,
      seoDescription: seoDescription.trim().slice(0, 320),
      seoKeywords: seoKeywords.trim().slice(0, 400),
      ogImageUrl: cleanOg,
      googleSiteVerification: googleSiteVerification.trim().slice(0, 120),
      orderIdPrefix: cleanPrefix,
      orderStartNumber: parsedNextNum,
      whatsappUrl: cleanWhatsapp,
      telegramUrl: cleanTelegram,
      updatedAt: nowIso,
    };

    try {
      await Promise.all([
        setDoc(doc(db, 'settings', 'branding'), payload, { merge: true }),
        setDoc(
          doc(db, 'settings', 'orderCounter'),
          {
            nextNumber: parsedNextNum,
            updatedAt: nowIso,
          },
          { merge: true }
        ),
      ]);

      writeLocalBrandingCache(payload);
      applyBrandingToDocument(payload);
      onBrandingSaved(payload);
      setLiveCounterLoaded(true);

      onToast(
        'success',
        'Site, SEO & Order ID settings saved',
        `Next customer order will be #${cleanPrefix}${parsedNextNum} (and increment automatically).`
      );
    } catch (err) {
      onToast(
        'error',
        'Could not save settings',
        err instanceof Error
          ? err.message
          : 'Make sure the latest firebase/firestore.rules are published in Firebase Console.'
      );
    } finally {
      setSaving(false);
    }
  };

  const previewPrefix = sanitizeOrderPrefix(orderIdPrefix);
  const previewStart = Math.max(1, Math.floor(Number(nextOrderNumber) || 100001));
  const previewLogoSrc = sanitizeSafeImageSrc(logoUrl) || klorixLogoImg;
  const previewIconSrc = sanitizeSafeImageSrc(iconUrl) || klorixIconImg;
  const previewHost =
    typeof window !== 'undefined' ? window.location.origin : 'https://klorixpanel.vercel.app';

  return (
    <form onSubmit={handleSaveAll} className="space-y-6 w-full">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-400">
            Customize website name, logo, favicon, SEO metadata, and sequential customer Order IDs
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            Site Branding, SEO &amp; Order ID
          </h1>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Save Site &amp; SEO Settings
        </button>
      </div>

      {/* Section 1: Unique Sequential Order ID System */}
      <section className="glass-surface rounded-2xl p-6 space-y-5 border-indigo-500/25">
        <div className="flex items-center gap-2.5">
          <Hash className="w-4 h-4 text-indigo-400" />
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Unique Sequential Order ID System
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Every customer order gets your own sequential ID automatically—hiding upstream
              provider IDs and never revealing whether an order is waiting in the local queue.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-end">
          <div className="md:col-span-4">
            <label htmlFor="order-prefix" className="block text-xs font-medium text-slate-300 mb-1.5">
              Order ID Prefix (Optional)
            </label>
            <input
              id="order-prefix"
              type="text"
              maxLength={12}
              value={orderIdPrefix}
              onChange={(e) => setOrderIdPrefix(e.target.value)}
              placeholder="Leave empty for numbers only, or e.g. KLX-"
              className="w-full rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="md:col-span-4">
            <label htmlFor="order-start" className="block text-xs font-medium text-slate-300 mb-1.5">
              Next Order Number (Auto-increments +1)
            </label>
            <input
              id="order-start"
              type="number"
              required
              min={1}
              max={999999999}
              value={nextOrderNumber}
              onChange={(e) => setNextOrderNumber(e.target.value)}
              className="w-full rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 text-sm font-mono text-slate-100 tabular-nums focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="md:col-span-4 rounded-xl bg-slate-950/80 border border-slate-800 px-4 py-2.5">
            <p className="text-[11px] text-slate-400">Live Preview (Next 3 Orders)</p>
            <p className="font-mono text-xs sm:text-sm font-semibold text-indigo-300 mt-1 tabular-nums truncate">
              #{previewPrefix}
              {previewStart}, #{previewPrefix}
              {previewStart + 1}, #{previewPrefix}
              {previewStart + 2}
            </p>
          </div>
        </div>
      </section>

      {/* Section 1b: Floating WhatsApp & Telegram Support Buttons */}
      <section className="glass-surface rounded-2xl p-6 space-y-5 border-emerald-500/20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <MessageCircle className="w-4 h-4 text-emerald-400 shrink-0" />
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                WhatsApp &amp; Telegram Floating Corner Button
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Paste your WhatsApp or Telegram link (or both). Whichever link you add will
                automatically show a direct floating button in the bottom-right corner of the site.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 text-[11px] font-medium">
            {sanitizeSupportLink(whatsappUrl, 'whatsapp') && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#25D366]/15 border border-[#25D366]/35 text-[#25D366]">
                WhatsApp Active
              </span>
            )}
            {sanitizeSupportLink(telegramUrl, 'telegram') && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#229ED9]/15 border border-[#229ED9]/35 text-[#38BDF8]">
                Telegram Active
              </span>
            )}
            {!sanitizeSupportLink(whatsappUrl, 'whatsapp') &&
              !sanitizeSupportLink(telegramUrl, 'telegram') && (
                <span className="text-slate-500">Hidden (no link set)</span>
              )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="support-whatsapp" className="block text-xs font-medium text-slate-300 mb-1.5">
              WhatsApp Link or Phone Number (Optional)
            </label>
            <div className="relative flex items-center gap-2">
              <input
                id="support-whatsapp"
                type="text"
                value={whatsappUrl}
                onChange={(e) => setWhatsappUrl(e.target.value)}
                placeholder="https://wa.me/88017XXXXXXXX or 017XXXXXXXX"
                className="w-full rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
              {whatsappUrl && (
                <button
                  type="button"
                  onClick={() => setWhatsappUrl('')}
                  title="Remove WhatsApp button"
                  className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            {sanitizeSupportLink(whatsappUrl, 'whatsapp') && (
              <p className="text-[11px] font-mono text-emerald-400 mt-1 truncate">
                Links to: {sanitizeSupportLink(whatsappUrl, 'whatsapp')}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="support-telegram" className="block text-xs font-medium text-slate-300 mb-1.5">
              Telegram Link or Username (Optional)
            </label>
            <div className="relative flex items-center gap-2">
              <div className="relative flex-1">
                <Send className="w-3.5 h-3.5 text-sky-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="support-telegram"
                  type="text"
                  value={telegramUrl}
                  onChange={(e) => setTelegramUrl(e.target.value)}
                  placeholder="https://t.me/yourchannel or @yourchannel"
                  className="w-full rounded-xl bg-slate-950/80 border border-slate-800 pl-9 pr-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>
              {telegramUrl && (
                <button
                  type="button"
                  onClick={() => setTelegramUrl('')}
                  title="Remove Telegram button"
                  className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            {sanitizeSupportLink(telegramUrl, 'telegram') && (
              <p className="text-[11px] font-mono text-sky-400 mt-1 truncate">
                Links to: {sanitizeSupportLink(telegramUrl, 'telegram')}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Section 2: Website Name & Logos */}
      <section className="glass-surface rounded-2xl p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <Palette className="w-4 h-4 text-violet-400" />
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Website Name, Logo &amp; Browser Favicon
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Upload PNG/JPG/WebP directly from your device or paste an HTTPS image URL. Updates
              the login page, sidebar, mobile header, and browser tab icon immediately.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="site-name" className="block text-xs font-medium text-slate-300 mb-1.5">
              Website Name
            </label>
            <input
              id="site-name"
              type="text"
              required
              maxLength={80}
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
              placeholder="Klorix Panel"
              className="w-full rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label
              htmlFor="site-subtitle"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Header Tagline / Subtitle (Optional)
            </label>
            <input
              id="site-subtitle"
              type="text"
              maxLength={40}
              value={siteSubtitle}
              onChange={(e) => setSiteSubtitle(e.target.value)}
              placeholder="Panel"
              className="w-full rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
          {/* Full Logo */}
          <div className="rounded-xl bg-slate-950/60 border border-slate-800/90 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">Full Logo (Sidebar &amp; Login)</span>
              {logoUrl && (
                <button
                  type="button"
                  onClick={() => setLogoUrl('')}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset Default
                </button>
              )}
            </div>

            <div className="h-16 rounded-xl bg-[#0B0F1A] border border-slate-800 flex items-center justify-center px-4 overflow-hidden">
              <img
                src={previewLogoSrc}
                alt={siteName || 'Logo preview'}
                className="max-h-10 w-auto object-contain"
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={logoUrl.startsWith('data:image/') ? '[Uploaded custom logo image]' : logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://example.com/logo.png (or upload)"
                className="flex-1 min-w-0 rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
              />
              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 cursor-pointer shrink-0">
                {uploadingField === 'logo' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                Upload
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => handleFileUpload(e, 'logo')}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Square Icon / Favicon */}
          <div className="rounded-xl bg-slate-950/60 border border-slate-800/90 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">Square Icon &amp; Browser Favicon</span>
              {iconUrl && (
                <button
                  type="button"
                  onClick={() => setIconUrl('')}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset Default
                </button>
              )}
            </div>

            <div className="h-16 rounded-xl bg-[#0B0F1A] border border-slate-800 flex items-center justify-center px-4 gap-3">
              <img
                src={previewIconSrc}
                alt="Favicon preview"
                className="w-10 h-10 object-contain rounded-lg"
              />
              <span className="text-xs text-slate-400">Shown in browser tab &amp; collapsed sidebar</span>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={iconUrl.startsWith('data:image/') ? '[Uploaded custom icon image]' : iconUrl}
                onChange={(e) => setIconUrl(e.target.value)}
                placeholder="https://example.com/icon.png (or upload)"
                className="flex-1 min-w-0 rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
              />
              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 cursor-pointer shrink-0">
                {uploadingField === 'icon' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                Upload
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/x-icon"
                  onChange={(e) => handleFileUpload(e, 'icon')}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: SEO & Social Sharing Metadata */}
      <section className="glass-surface rounded-2xl p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <Globe className="w-4 h-4 text-emerald-400" />
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              SEO, Meta Tags &amp; OpenGraph Social Preview
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Controls browser title, Google search snippet, OpenGraph cards, Twitter cards, and
              Schema.org structured data automatically.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="seo-title" className="text-xs font-medium text-slate-300">
                  SEO Page Title
                </label>
                <span
                  className={`text-[11px] font-mono ${
                    seoTitle.length >= 30 && seoTitle.length <= 65
                      ? 'text-emerald-400'
                      : 'text-slate-400'
                  }`}
                >
                  {seoTitle.length} / 60 chars
                </span>
              </div>
              <input
                id="seo-title"
                type="text"
                maxLength={120}
                value={seoTitle}
                onChange={(e) => setSeoTitle(e.target.value)}
                placeholder="Klorix Panel - Best Cheap SMM Panel in Bangladesh"
                className="w-full rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="seo-desc" className="text-xs font-medium text-slate-300">
                  Meta Description
                </label>
                <span
                  className={`text-[11px] font-mono ${
                    seoDescription.length >= 110 && seoDescription.length <= 165
                      ? 'text-emerald-400'
                      : 'text-slate-400'
                  }`}
                >
                  {seoDescription.length} / 160 chars
                </span>
              </div>
              <textarea
                id="seo-desc"
                rows={3}
                maxLength={320}
                value={seoDescription}
                onChange={(e) => setSeoDescription(e.target.value)}
                placeholder="Summarize your SMM panel services, fast delivery, and bKash/Nagad top-up support..."
                className="w-full rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-indigo-500 leading-relaxed"
              />
            </div>

            <div>
              <label htmlFor="seo-keywords" className="block text-xs font-medium text-slate-300 mb-1.5">
                SEO Keywords (comma separated)
              </label>
              <input
                id="seo-keywords"
                type="text"
                maxLength={400}
                value={seoKeywords}
                onChange={(e) => setSeoKeywords(e.target.value)}
                placeholder="smm panel, cheap smm panel, bkash smm panel, instagram followers, tiktok views"
                className="w-full rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="og-image" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Social Share Image URL (OG Image)
                </label>
                <input
                  id="og-image"
                  type="url"
                  value={ogImageUrl}
                  onChange={(e) => setOgImageUrl(e.target.value)}
                  placeholder="https://example.com/share-banner.png"
                  className="w-full rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label htmlFor="gsc-tag" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Google Search Console Verification Code
                </label>
                <input
                  id="gsc-tag"
                  type="text"
                  maxLength={120}
                  value={googleSiteVerification}
                  onChange={(e) => setGoogleSiteVerification(e.target.value)}
                  placeholder="Optional verification token"
                  className="w-full rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          </div>

          {/* Live Google Search Snippet Preview */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-4">
            <div className="rounded-2xl bg-slate-950/90 border border-slate-800 p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                <Search className="w-3.5 h-3.5 text-indigo-400" />
                <span>Google Search Result Preview</span>
              </div>

              <div className="rounded-xl bg-[#0D1220] border border-slate-800/80 p-4 space-y-1.5">
                <div className="flex items-center gap-2">
                  <img
                    src={previewIconSrc}
                    alt=""
                    className="w-4 h-4 rounded-sm object-contain shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-200 truncate">
                      {siteName || 'Klorix Panel'}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{previewHost}</p>
                  </div>
                </div>
                <h3 className="text-sm sm:text-base font-medium text-indigo-400 leading-snug line-clamp-2 pt-1">
                  {seoTitle || `${siteName || 'Klorix Panel'} - Modern SMM Panel`}
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed line-clamp-3">
                  {seoDescription || DEFAULT_BRANDING_SETTINGS.seoDescription}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-indigo-500/10 border border-indigo-500/25 p-4 flex items-start gap-2.5 text-xs text-indigo-200 leading-relaxed">
              <Sparkles className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
              <span>
                Changes save directly to Firestore (<span className="font-mono">settings/branding</span>{' '}
                &amp; <span className="font-mono">settings/orderCounter</span>) and apply immediately
                across the entire panel with zero environment variables.
              </span>
            </div>
          </div>
        </div>
      </section>
    </form>
  );
}

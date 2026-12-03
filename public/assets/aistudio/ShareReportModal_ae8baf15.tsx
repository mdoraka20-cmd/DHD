import React, { useState } from 'react';
import {
  Share2,
  X,
  Copy,
  Check,
  MessageCircle,
  Send,
  Mail,
  Download,
  Loader2,
  Smartphone,
  Facebook,
} from 'lucide-react';
import { downloadElementAsPdf, generatePdfFile } from '../utils/printHelper';

interface ShareReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  summaryText: string;
  elementId: string;
  filename: string;
  recipientPhone?: string;
  recipientName?: string;
  lang?: 'bn' | 'en';
}

/**
 * Converts Bengali numerals to ASCII and formats BD mobile numbers (01... -> 8801...)
 */
function normalizePhoneForWhatsApp(phone?: string): string | null {
  if (!phone) return null;
  const bnDigits = '০১২৩৪৫৬৭৮৯';
  const ascii = phone.replace(/[০-৯]/g, (d) => String(bnDigits.indexOf(d)));
  const digitsOnly = ascii.replace(/\D/g, '');
  if (digitsOnly.length < 10) return null;
  if (digitsOnly.startsWith('01') && digitsOnly.length === 11) {
    return `88${digitsOnly}`;
  }
  if (digitsOnly.startsWith('8801') && digitsOnly.length === 13) {
    return digitsOnly;
  }
  return digitsOnly;
}

export const ShareReportModal: React.FC<ShareReportModalProps> = ({
  isOpen,
  onClose,
  title,
  summaryText,
  elementId,
  filename,
  recipientPhone,
  recipientName,
  lang = 'bn',
}) => {
  const [messageText, setMessageText] = useState(summaryText);
  const [copied, setCopied] = useState(false);
  const [isSharingPdf, setIsSharingPdf] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  React.useEffect(() => {
    setMessageText(summaryText);
    setStatusNotice(null);
    setCopied(false);
  }, [summaryText, isOpen]);

  if (!isOpen) return null;

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';
  const encodedText = encodeURIComponent(messageText);
  const encodedTitle = encodeURIComponent(title);
  const encodedUrl = encodeURIComponent(currentUrl);
  const normalizedPhone = normalizePhoneForWhatsApp(recipientPhone);

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      setCopied(true);
      setStatusNotice(
        lang === 'en'
          ? 'Report summary copied to clipboard!'
          : 'রিপোর্টের লেখা কপি হয়েছে! এখন যেকোনো অ্যাপে পেস্ট করতে পারবেন।'
      );
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setStatusNotice(
        lang === 'en'
          ? 'Please select and copy the text manually.'
          : 'অনুগ্রহ করে টেক্সট বক্স থেকে লেখাটি সিলেক্ট করে কপি করুন।'
      );
    }
  };

  const handleNativeShareWithPdf = async () => {
    setIsSharingPdf(true);
    setStatusNotice(null);

    try {
      const pdfFile = await generatePdfFile(elementId, filename);

      if (typeof navigator !== 'undefined' && navigator.share) {
        if (pdfFile && navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
          await navigator.share({
            title,
            text: messageText,
            files: [pdfFile],
          });
          setIsSharingPdf(false);
          return;
        }

        // Fallback: text-only native share if file share is unsupported
        await navigator.share({
          title,
          text: messageText,
        });
        setIsSharingPdf(false);
        return;
      }

      // Desktop/iFrame fallback: download PDF + copy summary text
      await downloadElementAsPdf(elementId, filename);
      try {
        await navigator.clipboard.writeText(messageText);
      } catch {}
      setStatusNotice(
        lang === 'en'
          ? 'PDF downloaded and summary copied! Now select WhatsApp/Facebook below or attach the downloaded PDF.'
          : 'PDF ফাইল ডাউনলোড ও লেখা কপি হয়েছে! নিচের অ্যাপ বাটন থেকে পাঠান অথবা ডাউনলোড করা PDF সংযুক্ত করুন।'
      );
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        await downloadElementAsPdf(elementId, filename);
        setStatusNotice(
          lang === 'en'
            ? 'PDF downloaded! You can attach and send it via WhatsApp, Facebook Messenger, or Email.'
            : 'PDF ফাইল ডাউনলোড হয়েছে! এখন হোয়াটসঅ্যাপ, ফেসবুক মেসেঞ্জার বা ইমেইলে অ্যাটাচ করে পাঠাতে পারবেন।'
        );
      }
    } finally {
      setIsSharingPdf(false);
    }
  };

  const handleDownloadPdfOnly = async () => {
    setIsSharingPdf(true);
    const ok = await downloadElementAsPdf(elementId, filename);
    setIsSharingPdf(false);
    if (ok) {
      setStatusNotice(
        lang === 'en'
          ? 'PDF downloaded! Attach it in WhatsApp, Messenger, or Facebook.'
          : 'PDF ডাউনলোড হয়েছে! এখন হোয়াটসঅ্যাপ, মেসেঞ্জার বা ফেসবুকে পাঠাতে পারবেন।'
      );
    }
  };

  const whatsappUrl = `https://wa.me/?text=${encodedText}`;
  const directWhatsappUrl = normalizedPhone
    ? `https://wa.me/${normalizedPhone}?text=${encodedText}`
    : null;
  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedText}`;
  const telegramUrl = `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`;
  const emailUrl = `mailto:?subject=${encodedTitle}&body=${encodedText}`;

  return (
    <div className="noprint fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="bg-indigo-950 text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center">
              <Share2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base leading-tight">
                {lang === 'en' ? 'Send & Share Report' : 'রিপোর্ট পাঠান / শেয়ার করুন'}
              </h3>
              <p className="text-[11px] text-indigo-200 truncate max-w-[260px] sm:max-w-[340px]">
                {title}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-indigo-200 hover:text-white hover:bg-white/10 transition cursor-pointer"
            title={lang === 'en' ? 'Close' : 'বন্ধ করুন'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {/* Status notice */}
          {statusNotice && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold flex items-start gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{statusNotice}</span>
            </div>
          )}

          {/* Direct Native Share (PDF + Text to Any App) */}
          <button
            onClick={handleNativeShareWithPdf}
            disabled={isSharingPdf}
            className="w-full flex items-center justify-center gap-2.5 py-3 px-4 bg-gradient-to-r from-indigo-700 to-indigo-900 hover:from-indigo-800 hover:to-indigo-950 disabled:opacity-60 text-white rounded-xl font-bold text-sm shadow-md transition cursor-pointer"
          >
            {isSharingPdf ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Smartphone className="w-5 h-5" />
            )}
            <span>
              {isSharingPdf
                ? lang === 'en'
                  ? 'Preparing PDF...'
                  : 'PDF তৈরি হচ্ছে...'
                : lang === 'en'
                ? 'Send PDF Directly to Any App'
                : 'যেকোনো অ্যাপে সরাসরি PDF পাঠান'}
            </span>
          </button>

          {/* Direct Member WhatsApp button if member has mobile */}
          {directWhatsappUrl && recipientName && (
            <a
              href={directWhatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs sm:text-sm shadow-sm transition"
            >
              <MessageCircle className="w-4 h-4" />
              <span>
                {lang === 'en'
                  ? `Send to ${recipientName}'s WhatsApp (${recipientPhone})`
                  : `${recipientName}-এর হোয়াটসঅ্যাপে পাঠান (${recipientPhone})`}
              </span>
            </a>
          )}

          {/* Social & Messaging App Grid */}
          <div>
            <p className="text-xs font-bold text-slate-600 mb-2.5">
              {lang === 'en'
                ? 'Choose an app to send:'
                : 'সরাসরি পাঠাতে অ্যাপ নির্বাচন করুন:'}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 transition text-center"
              >
                <div className="w-9 h-9 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-xs">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold">
                  {lang === 'en' ? 'WhatsApp' : 'হোয়াটসঅ্যাপ'}
                </span>
              </a>

              <a
                href={facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  navigator.clipboard?.writeText(messageText).catch(() => {});
                }}
                className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 transition text-center"
              >
                <div className="w-9 h-9 rounded-full bg-blue-600 text-white flex items-center justify-center shadow-xs">
                  <Facebook className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold">
                  {lang === 'en' ? 'Facebook' : 'ফেসবুক'}
                </span>
              </a>

              <a
                href={telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 transition text-center"
              >
                <div className="w-9 h-9 rounded-full bg-sky-500 text-white flex items-center justify-center shadow-xs">
                  <Send className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold">
                  {lang === 'en' ? 'Telegram' : 'টেলিগ্রাম'}
                </span>
              </a>

              <a
                href={emailUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 transition text-center"
              >
                <div className="w-9 h-9 rounded-full bg-amber-500 text-white flex items-center justify-center shadow-xs">
                  <Mail className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold">
                  {lang === 'en' ? 'Email' : 'ইমেইল'}
                </span>
              </a>
            </div>
          </div>

          {/* Editable Report Summary Preview */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold text-slate-700">
                {lang === 'en' ? 'Report Message Text (Editable)' : 'পাঠানোর মেসেজ (প্রয়োজনে এডিট করুন)'}
              </label>
              <button
                onClick={handleCopyText}
                className="flex items-center gap-1 text-xs font-bold text-indigo-700 hover:text-indigo-900 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>
                  {copied
                    ? lang === 'en'
                      ? 'Copied'
                      : 'কপি হয়েছে'
                    : lang === 'en'
                    ? 'Copy Text'
                    : 'লেখা কপি করুন'}
                </span>
              </button>
            </div>
            <textarea
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              rows={6}
              className="w-full p-3 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none leading-relaxed"
            />
          </div>

          {/* Bottom quick tools */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <button
              onClick={handleDownloadPdfOnly}
              disabled={isSharingPdf}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{lang === 'en' ? 'Download PDF to Attach' : 'PDF ডাউনলোড করুন'}</span>
            </button>

            <button
              onClick={onClose}
              className="flex items-center gap-1.5 px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>{lang === 'en' ? 'Close' : 'বন্ধ করুন'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState, useEffect } from 'react';
import {
  Settings as SettingsIcon,
  Save,
  Trash2,
  Image as ImageIcon,
  CheckCircle2,
} from 'lucide-react';
import { useSamiti } from '../context/SamitiContext';

export const SettingsView: React.FC = () => {
  const { data, currentUser, updateSettings, lang, t } = useSamiti();
  const isAdmin = currentUser?.role === 'admin';

  const [heading, setHeading] = useState(data.settings.heading);
  const [subheading, setSubheading] = useState(data.settings.subheading || '');
  const [address, setAddress] = useState(data.settings.address);
  const [mobile, setMobile] = useState(data.settings.mobile);
  const [email, setEmail] = useState(data.settings.email || '');
  const [sharePrice, setSharePrice] = useState(data.settings.share_price || '');
  const [note, setNote] = useState(data.settings.note);
  const [logo, setLogo] = useState(data.settings.logo || '');
  const [signature, setSignature] = useState(data.settings.signature || '');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  useEffect(() => {
    setHeading(data.settings.heading);
    setSubheading(data.settings.subheading || '');
    setAddress(data.settings.address);
    setMobile(data.settings.mobile);
    setEmail(data.settings.email || '');
    setSharePrice(data.settings.share_price || '');
    setNote(data.settings.note);
    setLogo(data.settings.logo || '');
    setSignature(data.settings.signature || '');
  }, [data.settings]);

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3000);
  };

  const handleImagePick = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (b64: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = reader.result as string;
      if (rawDataUrl.length <= 280000) {
        setter(rawDataUrl);
        return;
      }
      // Resize oversized images cleanly so Firestore real-time sync always succeeds
      const img = new Image();
      img.onload = () => {
        const maxDim = 500;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/png');
          setter(compressed.length <= 450000 ? compressed : canvas.toDataURL('image/jpeg', 0.8));
        } else {
          setter(rawDataUrl.slice(0, 450000));
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      heading: heading.trim(),
      subheading: subheading.trim(),
      address: address.trim(),
      mobile: mobile.trim(),
      email: email.trim(),
      share_price: sharePrice.trim(),
      note: note.trim(),
      logo,
      signature,
    });
    setSavedSuccess(true);
    triggerToast(
      lang === 'en'
        ? 'Settings saved successfully!'
        : 'সেটিংস সফলভাবে সংরক্ষিত হয়েছে!'
    );
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const handleDeleteLogo = () => {
    setLogo('');
    updateSettings({ logo: '' });
    triggerToast(lang === 'en' ? 'Logo removed.' : 'লোগো মুছে ফেলা হয়েছে।');
  };

  const handleDeleteSignature = () => {
    setSignature('');
    updateSettings({ signature: '' });
    triggerToast(lang === 'en' ? 'Signature removed.' : 'স্বাক্ষর মুছে ফেলা হয়েছে।');
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl flex items-center gap-2 text-xs font-bold animate-in slide-in-from-top-2 border border-slate-700">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex justify-between items-center">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <SettingsIcon className="w-6 h-6 text-slate-700" />
            <span>
              {isAdmin
                ? t('settingsTitle')
                : lang === 'en'
                ? 'Organization Settings'
                : 'সমিতি সেটিংস (Organization Settings)'}
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {isAdmin
              ? t('settingsSubtitle')
              : lang === 'en'
              ? 'Configure organization name, addresses, receipt headers, logo, and signatures.'
              : 'সমিতির নাম, ঠিকানা, রিসিট হেডিং, লোগো ও স্বাক্ষর ব্যবস্থাপনা।'}
          </p>
        </div>

        {savedSuccess && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-bold animate-pulse">
            <CheckCircle2 className="w-4 h-4" />
            <span>{t('savedSuccessBadge')}</span>
          </div>
        )}
      </div>

      {/* Main Settings Form */}
      <form onSubmit={handleSave} className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-6">
        <h3 className="font-bold text-sm text-indigo-950 border-b pb-2 uppercase tracking-wide">
          {t('receiptAndReportHeadingSection')}
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {t('samitiNameLabel')} <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={heading}
              onChange={(e) => setHeading(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm font-bold text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {t('subheadingLabel')}
            </label>
            <input
              type="text"
              value={subheading}
              onChange={(e) => setSubheading(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {t('samitiAddressLabel')}
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {t('mobileContactLabel')}
            </label>
            <input
              type="text"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {t('emailLabel')}
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {t('defaultSharePriceLabel')}
            </label>
            <input
              type="number"
              value={sharePrice}
              onChange={(e) => setSharePrice(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm font-mono focus:ring-2 focus:ring-emerald-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            {t('receiptFooterNoteLabel')}
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white focus:outline-none"
          />
        </div>

        {/* Logo and Signature Uploads */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
          {/* Logo */}
          <div className="p-4 border border-slate-200 rounded-xl bg-slate-50/50">
            <label className="block text-xs font-bold text-slate-700 mb-2">
              {t('logoWatermarkLabel')}
            </label>
            <div className="flex items-center gap-4">
              {logo ? (
                <div className="relative w-20 h-20 bg-white border border-slate-300 rounded-lg p-1 flex items-center justify-center">
                  <img src={logo} alt="Logo" className="max-h-full max-w-full object-contain" />
                  <button
                    type="button"
                    onClick={handleDeleteLogo}
                    className="absolute -top-2 -right-2 bg-rose-600 text-white rounded-full p-1.5 shadow-md hover:bg-rose-700 cursor-pointer transition"
                    title={t('deleteLogoBtn')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="w-20 h-20 bg-white border-2 border-dashed border-slate-300 rounded-lg flex items-center justify-center text-slate-400">
                  <ImageIcon className="w-6 h-6" />
                </div>
              )}
              <div className="space-y-1">
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImagePick(e, setLogo)}
                  className="text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer"
                />
                <p className="text-[11px] text-slate-400">{t('pngJpgNote')}</p>
              </div>
            </div>
          </div>

          {/* Signature */}
          <div className="p-4 border border-slate-200 rounded-xl bg-slate-50/50">
            <label className="block text-xs font-bold text-slate-700 mb-2">
              {t('signatureImageLabel')}
            </label>
            <div className="flex items-center gap-4">
              {signature ? (
                <div className="relative w-28 h-16 bg-white border border-slate-300 rounded-lg p-1 flex items-center justify-center">
                  <img src={signature} alt="Signature" className="max-h-full max-w-full object-contain" />
                  <button
                    type="button"
                    onClick={handleDeleteSignature}
                    className="absolute -top-2 -right-2 bg-rose-600 text-white rounded-full p-1.5 shadow-md hover:bg-rose-700 cursor-pointer transition"
                    title={t('deleteSignatureBtn')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="w-28 h-16 bg-white border-2 border-dashed border-slate-300 rounded-lg flex items-center justify-center text-slate-400">
                  <span className="text-xs">{lang === 'en' ? 'No Signature' : 'স্বাক্ষর নেই'}</span>
                </div>
              )}
              <div className="space-y-1">
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImagePick(e, setSignature)}
                  className="text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer"
                />
                <p className="text-[11px] text-slate-400">{t('whiteBgNote')}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-3 border-t">
          <button
            type="submit"
            className="px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-sm font-bold shadow-sm transition cursor-pointer flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>{t('saveSettingsBtn')}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

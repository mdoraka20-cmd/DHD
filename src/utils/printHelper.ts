import html2pdf from 'html2pdf.js';

let cachedColorCtx: CanvasRenderingContext2D | null = null;

function getColorCtx(): CanvasRenderingContext2D | null {
  if (!cachedColorCtx && typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    cachedColorCtx = canvas.getContext('2d');
  }
  return cachedColorCtx;
}

/**
 * Converts modern CSS color functions (oklch, oklab, color-mix, etc.)
 * into standard hex or rgba() strings supported by html2canvas.
 */
function toSafeCssColor(cssColor: string, fallback = 'transparent'): string {
  if (!cssColor) return fallback;
  const trimmed = cssColor.trim();
  if (
    trimmed === 'transparent' ||
    trimmed === 'none' ||
    trimmed === 'inherit' ||
    trimmed === 'initial' ||
    trimmed === 'currentcolor' ||
    trimmed === 'currentColor'
  ) {
    return trimmed;
  }
  if (/^(rgba?\(|#)/i.test(trimmed)) {
    return trimmed;
  }
  const ctx = getColorCtx();
  if (!ctx) return fallback;
  try {
    ctx.fillStyle = '#000000';
    ctx.fillStyle = trimmed;
    const resolved = ctx.fillStyle;
    if (resolved && /^(rgba?\(|#)/i.test(resolved)) {
      return resolved;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

/**
 * Walks live DOM and cloned DOM in parallel to bake resolved RGB colors
 * directly onto the clone and strip unsupported CSS effects (oklch, blur, shadows, blend modes).
 */
function bakeSafeStyles(liveNode: Element, cloneNode: Element) {
  const cs = window.getComputedStyle(liveNode);

  if (cloneNode instanceof HTMLElement || cloneNode instanceof SVGElement) {
    const st = cloneNode.style;
    st.setProperty('color', toSafeCssColor(cs.color, '#0f172a'), 'important');
    st.setProperty('background-color', toSafeCssColor(cs.backgroundColor, 'transparent'), 'important');
    st.setProperty('border-top-color', toSafeCssColor(cs.borderTopColor, 'transparent'), 'important');
    st.setProperty('border-right-color', toSafeCssColor(cs.borderRightColor, 'transparent'), 'important');
    st.setProperty('border-bottom-color', toSafeCssColor(cs.borderBottomColor, 'transparent'), 'important');
    st.setProperty('border-left-color', toSafeCssColor(cs.borderLeftColor, 'transparent'), 'important');
    st.setProperty('outline-color', toSafeCssColor(cs.outlineColor, 'transparent'), 'important');
    st.setProperty('box-shadow', 'none', 'important');
    st.setProperty('text-shadow', 'none', 'important');
    st.setProperty('backdrop-filter', 'none', 'important');
    st.setProperty('-webkit-backdrop-filter', 'none', 'important');
    st.setProperty('filter', 'none', 'important');
    st.setProperty('mix-blend-mode', 'normal', 'important');
    st.setProperty('animation', 'none', 'important');
    st.setProperty('transition', 'none', 'important');

    if (
      cs.backgroundImage &&
      (cs.backgroundImage.includes('oklch') ||
        cs.backgroundImage.includes('oklab') ||
        cs.backgroundImage.includes('color-mix'))
    ) {
      st.setProperty('background-image', 'none', 'important');
    }

    if (liveNode instanceof SVGElement) {
      if (cs.fill && cs.fill !== 'none') {
        st.setProperty('fill', toSafeCssColor(cs.fill, '#0f172a'), 'important');
      }
      if (cs.stroke && cs.stroke !== 'none') {
        st.setProperty('stroke', toSafeCssColor(cs.stroke, 'none'), 'important');
      }
    }
  }

  const liveChildren = liveNode.children;
  const cloneChildren = cloneNode.children;
  const count = Math.min(liveChildren.length, cloneChildren.length);
  for (let i = 0; i < count; i++) {
    bakeSafeStyles(liveChildren[i], cloneChildren[i]);
  }
}

/**
 * Strips Tailwind v4 oklch/oklab/color-mix tokens and external font links inside html2canvas's cloned document
 * so html2canvas never hangs or crashes during stylesheet parsing.
 */
function sanitizeClonedDocument(clonedDoc: Document) {
  // Remove external stylesheet links (e.g., Google Fonts) that can stall CORS fetching
  clonedDoc.querySelectorAll('link[rel="stylesheet"]').forEach((link) => {
    const href = link.getAttribute('href') || '';
    if (href.startsWith('http')) {
      link.remove();
    }
  });

  // Remove any .noprint elements or overlays inside the cloned document
  clonedDoc.querySelectorAll('.noprint').forEach((el) => el.remove());

  // Sanitize modern color functions in <style> tags
  clonedDoc.querySelectorAll('style').forEach((styleTag) => {
    const text = styleTag.textContent;
    if (!text) return;
    if (
      text.includes('oklch') ||
      text.includes('oklab') ||
      text.includes('color-mix')
    ) {
      styleTag.textContent = text
        .replace(/color-mix\([^;{}]*\)/g, 'transparent')
        .replace(/oklch\([^)]*\)/g, '#334155')
        .replace(/oklab\([^)]*\)/g, '#334155')
        .replace(/lch\([^)]*\)/g, '#334155')
        .replace(/lab\([^)]*\)/g, '#334155');
    }
  });
}

function cleanupHtml2PdfArtifacts(container?: HTMLElement | null) {
  if (container && document.body.contains(container)) {
    document.body.removeChild(container);
  }
  // Always clean up any orphaned html2pdf full-screen overlays that can block clicks
  document.querySelectorAll('.html2pdf__overlay').forEach((el) => el.remove());
}

function createPrintableClone(elementId: string): {
  clone: HTMLElement;
  container: HTMLElement;
} | null {
  const element = document.getElementById(elementId);
  if (!element) {
    console.error(`Element #${elementId} not found for PDF export.`);
    return null;
  }

  const clone = element.cloneNode(true) as HTMLElement;
  bakeSafeStyles(element, clone);

  clone.style.width = '760px';
  clone.style.margin = '0 auto';
  clone.style.backgroundColor = '#ffffff';
  clone.style.color = '#0f172a';
  clone.style.padding = '16px';

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-9999px';
  container.style.top = '0';
  container.style.width = '780px';
  container.style.backgroundColor = '#ffffff';
  container.style.pointerEvents = 'none';
  container.style.zIndex = '-1';
  container.appendChild(clone);
  document.body.appendChild(container);

  return { clone, container };
}

function buildPdfOptions(cleanFilename: string) {
  return {
    margin: [8, 8, 8, 8],
    filename: cleanFilename,
    image: { type: 'jpeg' as const, quality: 0.95 },
    html2canvas: {
      scale: 1.5,
      useCORS: true,
      allowTaint: true,
      logging: false,
      backgroundColor: '#ffffff',
      onclone: (clonedDoc: Document) => {
        sanitizeClonedDocument(clonedDoc);
      },
    },
    jsPDF: {
      unit: 'mm' as const,
      format: 'a4' as const,
      orientation: 'portrait' as const,
    },
  };
}

function withTimeout<T>(promise: Promise<T>, ms = 12000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('PDF generation timed out'));
    }, ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

/**
 * Downloads an HTML element as a crisp, printable A4 PDF file without hanging.
 */
export async function downloadElementAsPdf(
  elementId: string,
  filename: string
): Promise<boolean> {
  const prepared = createPrintableClone(elementId);
  if (!prepared) return false;

  const { clone, container } = prepared;
  const cleanFilename = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  const opt = buildPdfOptions(cleanFilename);

  try {
    await withTimeout((html2pdf() as any).set(opt).from(clone).save());
    return true;
  } catch (err) {
    console.error('Error generating PDF:', err);
    return false;
  } finally {
    cleanupHtml2PdfArtifacts(container);
  }
}

/**
 * Generates an A4 PDF File object from an HTML element for Web Share API or attachment.
 */
export async function generatePdfFile(
  elementId: string,
  filename: string
): Promise<File | null> {
  const prepared = createPrintableClone(elementId);
  if (!prepared) return null;

  const { clone, container } = prepared;
  const cleanFilename = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  const opt = buildPdfOptions(cleanFilename);

  try {
    const blob: Blob = await withTimeout(
      (html2pdf() as any).set(opt).from(clone).outputPdf('blob')
    );
    return new File([blob], cleanFilename, { type: 'application/pdf' });
  } catch (err) {
    console.error('Error generating PDF file:', err);
    return null;
  } finally {
    cleanupHtml2PdfArtifacts(container);
  }
}

/**
 * Robust print helper:
 * 1. Outside sandboxed iframe: calls native window.print() instantaneously.
 * 2. Inside sandboxed iframe (where Chrome blocks window.print()): falls back cleanly to hang-proof PDF download.
 */
export async function printOrDownloadPdf(
  elementId: string,
  filename: string
): Promise<{ method: 'print' | 'pdf'; success: boolean }> {
  const inIframe = window.self !== window.top;

  if (!inIframe) {
    try {
      window.focus();
      window.print();
      return { method: 'print', success: true };
    } catch (e) {
      console.warn('Native window.print() failed, falling back to PDF:', e);
    }
  }

  // In iframe preview environments where native print modal is blocked by sandbox,
  // generate and download the crisp A4 PDF cleanly.
  const pdfOk = await downloadElementAsPdf(elementId, filename);
  return { method: 'pdf', success: pdfOk };
}

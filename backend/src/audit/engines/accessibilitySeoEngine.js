import { CHECK_STATUS } from '../config/categories.js';

export async function runAccessibilitySeoEngine(context, { axeRunner = null } = {}) {
  const discovery = context.artifacts?.websiteDiscovery;
  const repo = context.artifacts?.repoSummary;
  const checks = [];
  const a11yEnabled = context.categorySet.has('ACCESSIBILITY_UX');
  const seoEnabled = context.categorySet.has('SEO_BEST_PRACTICES');

  const html = discovery?.html || '';
  const allSource = (repo?.files || []).map((f) => f.content).join('\n');

  if (a11yEnabled) {
    if (discovery && html) {
      const hasLang = /<html\b[^>]*\blang\s*=\s*["'][a-z]{2,}/i.test(html);
      const hasMain = /<main\b|role\s*=\s*["']main["']/i.test(html);
      const h1Count = (html.match(/<h1\b/gi) || []).length;
      const imgs = html.match(/<img\b[^>]*>/gi) || [];
      const imgsWithoutAlt = imgs.filter((tag) => !/\balt\s*=/i.test(tag)).length;
      const viewportMatch = html.match(/<meta\b[^>]*name\s*=\s*["']viewport["'][^>]*>/i);
      const blocksZoom = viewportMatch && /user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\.0)?/i.test(viewportMatch[0]);

      checks.push(
        {
          testId: 'A11Y-SEMANTIC-HTML',
          canonicalKey: 'a11y-semantic-html-lang',
          category: 'ACCESSIBILITY_UX',
          name: 'Semantic Landmarks, Language & Heading Hierarchy',
          severity: 'Medium',
          weight: 1.5,
          status: hasLang && (hasMain || h1Count > 0) ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING,
          evidence: { hasLang, hasMain, h1Count },
          remediation: 'Declare <html lang="...">, include a <main> landmark, and maintain an orderly heading hierarchy.'
        },
        {
          testId: 'A11Y-IMAGE-ALT',
          canonicalKey: 'a11y-image-alt-attributes',
          category: 'ACCESSIBILITY_UX',
          name: 'Image Alternative Text',
          severity: 'Medium',
          weight: 1,
          status: imgsWithoutAlt === 0 ? CHECK_STATUS.PASS : CHECK_STATUS.FAIL,
          evidence: { totalImages: imgs.length, missingAlt: imgsWithoutAlt },
          remediation: imgsWithoutAlt > 0 ? 'Add descriptive alt attributes (or alt="" for decorative images) to every <img>.' : ''
        },
        {
          testId: 'A11Y-MOBILE-VIEWPORT',
          canonicalKey: 'a11y-viewport-zoom',
          category: 'ACCESSIBILITY_UX',
          name: 'Responsive Viewport & Zoom Accessibility',
          severity: 'High',
          weight: 1,
          status: viewportMatch && !blocksZoom ? CHECK_STATUS.PASS : CHECK_STATUS.FAIL,
          evidence: { hasViewportMeta: Boolean(viewportMatch), blocksPinchZoom: Boolean(blocksZoom) },
          remediation: 'Include a responsive viewport meta tag without user-scalable=no or maximum-scale=1.'
        }
      );
    }

    if (repo?.files?.length) {
      const hasFocusVisible = /:focus-visible|focus-visible:/i.test(allSource);
      const hasReducedMotion = /prefers-reduced-motion|motion-reduce/i.test(allSource);
      const hasAriaOrLabels = /\bhtmlFor\s*=|\baria-label\s*=|\baria-labelledby\s*=/.test(allSource);
      checks.push({
        testId: 'A11Y-SOURCE-CONTROLS',
        canonicalKey: 'a11y-focus-labels-motion',
        category: 'ACCESSIBILITY_UX',
        name: 'Keyboard Focus Rings, Form Labels & Motion Preferences',
        severity: 'Medium',
        weight: 1.5,
        status: hasFocusVisible && hasAriaOrLabels ? (hasReducedMotion ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING) : CHECK_STATUS.WARNING,
        evidence: { hasFocusVisible, hasAriaOrLabels, hasReducedMotion },
        remediation: 'Ensure visible :focus-visible styles, linked form labels, and prefers-reduced-motion support.'
      });
    }

    if (typeof axeRunner === 'function' && discovery) {
      const axeRes = await axeRunner(discovery.finalUrl, { signal: context.signal });
      checks.push({
        testId: 'A11Y-AXE-RUNTIME',
        canonicalKey: 'a11y-axe-wcag22',
        category: 'ACCESSIBILITY_UX',
        name: 'WCAG 2.2 AA Runtime Contrast & ARIA Check (axe-core)',
        severity: 'High',
        weight: 1.5,
        status: (axeRes.violations || []).length === 0 ? CHECK_STATUS.PASS : CHECK_STATUS.FAIL,
        evidence: axeRes,
        remediation: 'Resolve WCAG 2.2 contrast and ARIA violations reported by axe-core.'
      });
    } else if (discovery) {
      checks.push({
        testId: 'A11Y-AXE-RUNTIME',
        canonicalKey: 'a11y-axe-wcag22',
        category: 'ACCESSIBILITY_UX',
        name: 'WCAG 2.2 AA Computed Contrast Check (axe-core)',
        severity: 'Medium',
        weight: 1,
        status: CHECK_STATUS.NOT_TESTED,
        evidence: 'Headless browser axe-core runtime is unavailable in current host environment.'
      });
    }
  }

  if (seoEnabled && discovery && html) {
    const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].trim() : '';
    const descMatch =
      html.match(/<meta\b[^>]*name\s*=\s*["']description["'][^>]*content\s*=\s*["']([^"']*)["']/i) ||
      html.match(/<meta\b[^>]*content\s*=\s*["']([^"']*)["'][^>]*name\s*=\s*["']description["']/i);
    const metaDesc = descMatch ? descMatch[1].trim() : '';
    const hasCanonical = /<link\b[^>]*rel\s*=\s*["']canonical["']/i.test(html);
    const hasOg = /property\s*=\s*["']og:(title|description)["']/i.test(html);
    const hasJsonLd = /type\s*=\s*["']application\/ld\+json["']/i.test(html);

    checks.push(
      {
        testId: 'SEO-META-BASICS',
        canonicalKey: 'seo-title-description',
        category: 'SEO_BEST_PRACTICES',
        name: 'Page Title & Meta Description',
        severity: 'Medium',
        weight: 2,
        status: title.length >= 10 && metaDesc.length >= 30 ? CHECK_STATUS.PASS : title ? CHECK_STATUS.WARNING : CHECK_STATUS.FAIL,
        evidence: { titleLength: title.length, metaDescriptionLength: metaDesc.length },
        remediation: 'Provide a descriptive <title> (10-70 chars) and <meta name="description"> (50-160 chars).'
      },
      {
        testId: 'SEO-CRAWLABILITY',
        canonicalKey: 'seo-robots-sitemap',
        category: 'SEO_BEST_PRACTICES',
        name: 'Search Engine Crawlability (robots.txt & sitemap.xml)',
        severity: 'Low',
        weight: 1.5,
        status:
          discovery.robotsTxt?.present && discovery.sitemapXml?.present
            ? CHECK_STATUS.PASS
            : discovery.robotsTxt?.present || discovery.sitemapXml?.present
              ? CHECK_STATUS.WARNING
              : CHECK_STATUS.FAIL,
        evidence: { robotsTxt: discovery.robotsTxt, sitemapXml: discovery.sitemapXml },
        remediation: 'Publish valid /robots.txt and /sitemap.xml endpoints for search crawlers.'
      },
      {
        testId: 'SEO-CANONICAL-SOCIAL',
        canonicalKey: 'seo-canonical-og-jsonld',
        category: 'SEO_BEST_PRACTICES',
        name: 'Canonical URL, Open Graph & Structured Data',
        severity: 'Low',
        weight: 1.5,
        status: hasCanonical && hasOg ? (hasJsonLd ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING) : CHECK_STATUS.WARNING,
        evidence: { hasCanonical, hasOpenGraph: hasOg, hasJsonLd },
        remediation: 'Add <link rel="canonical">, Open Graph tags, and JSON-LD structured data.'
      }
    );
  } else if (seoEnabled && !discovery) {
    checks.push({
      testId: 'SEO-LIVE-REQUIRED',
      canonicalKey: 'seo-live-html-unavailable',
      category: 'SEO_BEST_PRACTICES',
      name: 'Live Crawlability & Metadata Assessment',
      severity: 'Low',
      weight: 2,
      status: CHECK_STATUS.NOT_TESTED,
      evidence: 'Live website URL was not provided in Source-Code-only mode.'
    });
  }

  return {
    checks,
    artifacts: {
      accessibilitySeoSummary: {
        inspectedLiveHtml: Boolean(html),
        inspectedSourceFiles: repo?.files?.length || 0
      }
    }
  };
}

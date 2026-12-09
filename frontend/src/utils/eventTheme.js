export const DEFAULT_CHART_PALETTE = [
  '#7c3aed',
  '#3b82f6',
  '#06b6d4',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#6366f1',
  '#14b8a6',
  '#f97316',
  '#8b5cf6',
  '#64748b'
];

function createCategoryTheme({
  key,
  label,
  primaryEmoji,
  emojis,
  tagline,
  primary,
  secondary,
  darkSoftBg,
  darkSoftBorder,
  darkHeaderGradient,
  darkAccentText,
  lightSoftBg,
  lightSoftBorder,
  lightHeaderGradient,
  lightAccentText,
  chartPalette
}) {
  return {
    key,
    label,
    primaryEmoji,
    emojis,
    tagline,
    primary,
    secondary,
    progressGradient: `linear-gradient(90deg, ${primary} 0%, ${secondary} 100%)`,
    chartPalette: chartPalette || DEFAULT_CHART_PALETTE,
    dark: {
      softBg: darkSoftBg,
      softBorder: darkSoftBorder,
      headerGradient: darkHeaderGradient,
      accentText: darkAccentText
    },
    light: {
      softBg: lightSoftBg,
      softBorder: lightSoftBorder,
      headerGradient: lightHeaderGradient,
      accentText: lightAccentText
    }
  };
}

export const EVENT_THEMES = {
  birthday: createCategoryTheme({
    key: 'birthday',
    label: 'Birthday Celebration',
    primaryEmoji: '🎂',
    emojis: ['🎂', '🎈', '🎉', '🎁'],
    tagline: 'Festive celebration & joyful moments',
    primary: '#ec4899',
    secondary: '#f59e0b',
    darkSoftBg: 'rgba(236, 72, 153, 0.14)',
    darkSoftBorder: 'rgba(236, 72, 153, 0.32)',
    darkHeaderGradient: 'linear-gradient(135deg, rgba(16, 23, 39, 0.98) 0%, rgba(45, 22, 42, 0.92) 100%)',
    darkAccentText: '#f472b6',
    lightSoftBg: '#fdf2f8',
    lightSoftBorder: '#fbcfe8',
    lightHeaderGradient: 'linear-gradient(135deg, #ffffff 0%, #fdf2f8 100%)',
    lightAccentText: '#be185d',
    chartPalette: ['#ec4899', '#f59e0b', '#8b5cf6', '#06b6d4', '#10b981', '#f43f5e', '#6366f1', '#14b8a6', '#f97316', '#d946ef', '#64748b']
  }),
  hackathon: createCategoryTheme({
    key: 'hackathon',
    label: 'Tech Hackathon',
    primaryEmoji: '💻',
    emojis: ['💻', '👨‍💻', '⚡', '🚀'],
    tagline: 'Rapid building, coding & innovation',
    primary: '#06b6d4',
    secondary: '#8b5cf6',
    darkSoftBg: 'rgba(6, 182, 212, 0.14)',
    darkSoftBorder: 'rgba(6, 182, 212, 0.32)',
    darkHeaderGradient: 'linear-gradient(135deg, rgba(16, 23, 39, 0.98) 0%, rgba(17, 36, 52, 0.92) 100%)',
    darkAccentText: '#22d3ee',
    lightSoftBg: '#ecfeff',
    lightSoftBorder: '#a5f3fc',
    lightHeaderGradient: 'linear-gradient(135deg, #ffffff 0%, #ecfeff 100%)',
    lightAccentText: '#0e7490',
    chartPalette: ['#06b6d4', '#8b5cf6', '#3b82f6', '#10b981', '#6366f1', '#f59e0b', '#14b8a6', '#ec4899', '#f97316', '#0ea5e9', '#64748b']
  }),
  wedding: createCategoryTheme({
    key: 'wedding',
    label: 'Wedding Celebration',
    primaryEmoji: '💍',
    emojis: ['💍', '🌸', '🥂', '❤️'],
    tagline: 'Warm champagne elegance & timeless moments',
    primary: '#f43f5e',
    secondary: '#f59e0b',
    darkSoftBg: 'rgba(244, 63, 94, 0.14)',
    darkSoftBorder: 'rgba(251, 191, 36, 0.30)',
    darkHeaderGradient: 'linear-gradient(135deg, rgba(16, 23, 39, 0.98) 0%, rgba(44, 24, 34, 0.92) 100%)',
    darkAccentText: '#fb7185',
    lightSoftBg: '#fff1f2',
    lightSoftBorder: '#fecdd3',
    lightHeaderGradient: 'linear-gradient(135deg, #ffffff 0%, #fff1f2 100%)',
    lightAccentText: '#be123c',
    chartPalette: ['#f43f5e', '#f59e0b', '#fb7185', '#d97706', '#a855f7', '#ec4899', '#14b8a6', '#6366f1', '#fbbf24', '#8b5cf6', '#64748b']
  }),
  conference: createCategoryTheme({
    key: 'conference',
    label: 'Conference & Seminar',
    primaryEmoji: '🎤',
    emojis: ['🎤', '🎙️', '💼', '📊'],
    tagline: 'Focused keynotes, insights & structured sessions',
    primary: '#6366f1',
    secondary: '#3b82f6',
    darkSoftBg: 'rgba(99, 102, 241, 0.14)',
    darkSoftBorder: 'rgba(99, 102, 241, 0.34)',
    darkHeaderGradient: 'linear-gradient(135deg, rgba(16, 23, 39, 0.98) 0%, rgba(27, 30, 62, 0.92) 100%)',
    darkAccentText: '#818cf8',
    lightSoftBg: '#eef2ff',
    lightSoftBorder: '#c7d2fe',
    lightHeaderGradient: 'linear-gradient(135deg, #ffffff 0%, #eef2ff 100%)',
    lightAccentText: '#4338ca',
    chartPalette: ['#6366f1', '#3b82f6', '#06b6d4', '#8b5cf6', '#10b981', '#0ea5e9', '#f59e0b', '#14b8a6', '#ec4899', '#64748b', '#4f46e5']
  }),
  sports: createCategoryTheme({
    key: 'sports',
    label: 'Sports Event',
    primaryEmoji: '🏆',
    emojis: ['🏆', '⚽', '🔥', '🥇'],
    tagline: 'Competitive energy, teamwork & milestones',
    primary: '#ef4444',
    secondary: '#f97316',
    darkSoftBg: 'rgba(239, 68, 68, 0.14)',
    darkSoftBorder: 'rgba(249, 115, 22, 0.34)',
    darkHeaderGradient: 'linear-gradient(135deg, rgba(16, 23, 39, 0.98) 0%, rgba(48, 23, 24, 0.92) 100%)',
    darkAccentText: '#f87171',
    lightSoftBg: '#fef2f2',
    lightSoftBorder: '#fecaca',
    lightHeaderGradient: 'linear-gradient(135deg, #ffffff 0%, #fff7ed 100%)',
    lightAccentText: '#b91c1c',
    chartPalette: ['#ef4444', '#f97316', '#f59e0b', '#3b82f6', '#10b981', '#dc2626', '#6366f1', '#06b6d4', '#8b5cf6', '#eab308', '#64748b']
  }),
  concert: createCategoryTheme({
    key: 'concert',
    label: 'Concert & Music',
    primaryEmoji: '🎵',
    emojis: ['🎵', '🎤', '🎧', '✨'],
    tagline: 'Live sound, stage lighting & audience energy',
    primary: '#8b5cf6',
    secondary: '#d946ef',
    darkSoftBg: 'rgba(139, 92, 246, 0.16)',
    darkSoftBorder: 'rgba(167, 139, 250, 0.34)',
    darkHeaderGradient: 'linear-gradient(135deg, rgba(16, 23, 39, 0.98) 0%, rgba(39, 24, 64, 0.92) 100%)',
    darkAccentText: '#c084fc',
    lightSoftBg: '#f5f3ff',
    lightSoftBorder: '#ddd6fe',
    lightHeaderGradient: 'linear-gradient(135deg, #ffffff 0%, #faf5ff 100%)',
    lightAccentText: '#6d28d9',
    chartPalette: ['#8b5cf6', '#d946ef', '#06b6d4', '#ec4899', '#6366f1', '#3b82f6', '#f59e0b', '#10b981', '#a855f7', '#14b8a6', '#64748b']
  }),
  educational: createCategoryTheme({
    key: 'educational',
    label: 'Educational & Workshop',
    primaryEmoji: '📚',
    emojis: ['📚', '🎓', '💡', '✏️'],
    tagline: 'Hands-on learning & collaborative growth',
    primary: '#14b8a6',
    secondary: '#06b6d4',
    darkSoftBg: 'rgba(20, 184, 166, 0.14)',
    darkSoftBorder: 'rgba(20, 184, 166, 0.32)',
    darkHeaderGradient: 'linear-gradient(135deg, rgba(16, 23, 39, 0.98) 0%, rgba(16, 40, 44, 0.92) 100%)',
    darkAccentText: '#2dd4bf',
    lightSoftBg: '#f0fdfa',
    lightSoftBorder: '#99f6e4',
    lightHeaderGradient: 'linear-gradient(135deg, #ffffff 0%, #f0fdfa 100%)',
    lightAccentText: '#0f766e',
    chartPalette: ['#14b8a6', '#06b6d4', '#3b82f6', '#6366f1', '#10b981', '#8b5cf6', '#f59e0b', '#0ea5e9', '#ec4899', '#22c55e', '#64748b']
  }),
  festival: createCategoryTheme({
    key: 'festival',
    label: 'Festival & Cultural',
    primaryEmoji: '🎊',
    emojis: ['🎊', '🪔', '🌺', '✨'],
    tagline: 'Vibrant culture, lights & community celebration',
    primary: '#a855f7',
    secondary: '#f97316',
    darkSoftBg: 'rgba(168, 85, 247, 0.14)',
    darkSoftBorder: 'rgba(249, 115, 22, 0.32)',
    darkHeaderGradient: 'linear-gradient(135deg, rgba(16, 23, 39, 0.98) 0%, rgba(44, 24, 58, 0.92) 100%)',
    darkAccentText: '#c084fc',
    lightSoftBg: '#faf5ff',
    lightSoftBorder: '#e9d5ff',
    lightHeaderGradient: 'linear-gradient(135deg, #ffffff 0%, #fff7ed 100%)',
    lightAccentText: '#7e22ce',
    chartPalette: ['#a855f7', '#f97316', '#ec4899', '#eab308', '#06b6d4', '#8b5cf6', '#10b981', '#3b82f6', '#f43f5e', '#6366f1', '#64748b']
  }),
  corporate: createCategoryTheme({
    key: 'corporate',
    label: 'Corporate & Business',
    primaryEmoji: '💼',
    emojis: ['💼', '🤝', '📈', '🏛️'],
    tagline: 'Executive alignment & polished operations',
    primary: '#3b82f6',
    secondary: '#64748b',
    darkSoftBg: 'rgba(59, 130, 246, 0.14)',
    darkSoftBorder: 'rgba(59, 130, 246, 0.32)',
    darkHeaderGradient: 'linear-gradient(135deg, rgba(16, 23, 39, 0.98) 0%, rgba(20, 32, 58, 0.92) 100%)',
    darkAccentText: '#60a5fa',
    lightSoftBg: '#eff6ff',
    lightSoftBorder: '#bfdbfe',
    lightHeaderGradient: 'linear-gradient(135deg, #ffffff 0%, #eff6ff 100%)',
    lightAccentText: '#1d4ed8',
    chartPalette: ['#3b82f6', '#0ea5e9', '#6366f1', '#64748b', '#14b8a6', '#8b5cf6', '#10b981', '#06b6d4', '#f59e0b', '#475569', '#94a3b8']
  }),
  default: createCategoryTheme({
    key: 'default',
    label: 'Custom Event',
    primaryEmoji: '📅',
    emojis: ['📅', '✨', '🎯', '📋'],
    tagline: 'Tailored planning with structured execution',
    primary: '#7c3aed',
    secondary: '#06b6d4',
    darkSoftBg: 'rgba(124, 58, 237, 0.14)',
    darkSoftBorder: 'rgba(124, 58, 237, 0.32)',
    darkHeaderGradient: 'linear-gradient(135deg, rgba(16, 23, 39, 0.98) 0%, rgba(24, 30, 54, 0.94) 100%)',
    darkAccentText: '#a78bfa',
    lightSoftBg: '#f5f3ff',
    lightSoftBorder: '#ddd6fe',
    lightHeaderGradient: 'linear-gradient(135deg, #ffffff 0%, #f5f3ff 100%)',
    lightAccentText: '#6d28d9',
    chartPalette: DEFAULT_CHART_PALETTE
  })
};

export function resolveThemeVariant(baseTheme, isDark = true) {
  const modeProps = isDark ? baseTheme.dark : baseTheme.light;
  return {
    ...baseTheme,
    ...modeProps
  };
}

export function getEventTheme(eventType = '', eventName = '', isDark = true) {
  const type = String(eventType || '').toLowerCase();
  const name = String(eventName || '').toLowerCase();

  let base = EVENT_THEMES.default;

  if (type === 'birthday') base = EVENT_THEMES.birthday;
  else if (type === 'hackathon') base = EVENT_THEMES.hackathon;
  else if (type === 'wedding') base = EVENT_THEMES.wedding;
  else if (type === 'conference' || type === 'seminar') base = EVENT_THEMES.conference;
  else if (type === 'concert' || type.includes('music') || type.includes('entertainment')) {
    base = EVENT_THEMES.concert;
  } else if (type === 'workshop' || type.includes('educational')) base = EVENT_THEMES.educational;
  else if (type === 'college fest' || type.includes('festival') || type.includes('cultural')) {
    base = EVENT_THEMES.festival;
  } else if (type === 'corporate event' || type.includes('business')) {
    base = EVENT_THEMES.corporate;
  } else if (
    type.includes('sport') ||
    /\b(sports?|tournament|cricket|football|marathon|athletics?)\b/.test(name)
  ) {
    base = EVENT_THEMES.sports;
  } else if (/\b(birthday|bday)\b/.test(name)) base = EVENT_THEMES.birthday;
  else if (/\b(hackathon|coding|devfest|hack)\b/.test(name)) base = EVENT_THEMES.hackathon;
  else if (/\b(wedding|anniversary|reception|bridal|engagement)\b/.test(name)) {
    base = EVENT_THEMES.wedding;
  } else if (/\b(conference|seminar|symposium|summit)\b/.test(name)) base = EVENT_THEMES.conference;
  else if (/\b(concert|music|dj|gig|live)\b/.test(name)) base = EVENT_THEMES.concert;
  else if (/\b(workshop|bootcamp|class|lecture|school|study|training)\b/.test(name)) {
    base = EVENT_THEMES.educational;
  } else if (/\b(fest|festival|cultural|carnival|diwali|holi)\b/.test(name)) {
    base = EVENT_THEMES.festival;
  } else if (/\b(corporate|executive|board|townhall|offsite)\b/.test(name)) {
    base = EVENT_THEMES.corporate;
  }

  return resolveThemeVariant(base, isDark);
}

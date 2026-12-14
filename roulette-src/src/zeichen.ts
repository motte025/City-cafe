// Feine Strichzeichen statt Emojis
const s=(d:string)=>`<svg class="zeichen" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const Z={
 wuerfel:s('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01" stroke-width="2.6"/>'),
 pause:s('<path d="M9 5.5v13M15 5.5v13" stroke-width="2.6"/>'),
 weiter:s('<path d="M8 5.5l10.5 6.5L8 18.5z" fill="currentColor"/>'),
 ton:s('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4.2 4.2 0 010 6M18 6.5a7.8 7.8 0 010 11"/>'),
 stumm:s('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
 regler:s('<path d="M4 7h9M18 7h2M4 12h2M11 12h9M4 17h7M16 17h4"/><circle cx="15.5" cy="7" r="2.3"/><circle cx="8.5" cy="12" r="2.3"/><circle cx="13.5" cy="17" r="2.3"/>'),
 voll:s('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'),
 uhr:s('<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/>'),
 kugel:s('<circle cx="12" cy="12" r="8"/><path d="M8.2 9.8A4.6 4.6 0 0111 7.4"/>'),
 kessel:s('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>'),
 holz:s('<path d="M4 6h16v12H4z"/><path d="M4 10c5-2 8 2 16 0M4 14c6 2 9-2 16 0"/>'),
 gravur:s('<path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="M14 7l3 3M12 20h8"/>'),
 vorlage:s('<rect x="4" y="4" width="16" height="11" rx="2"/><path d="M8 20h8M12 15v5M8 8.5h8M8 11.5h5"/>'),
 schrift:s('<path d="M5 19L11.5 5 18 19M7.5 14h8"/>'),
 tafel:s('<rect x="3.5" y="6" width="17" height="10" rx="2"/><path d="M7 10h10M7 13h6M12 16v4"/>'),
 kreuz:s('<path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="3.2"/>'),
 bild:s('<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8"/>')};

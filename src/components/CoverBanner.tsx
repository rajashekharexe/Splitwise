import { Camera } from 'lucide-react';
import type { Group } from '../types/splitly';

interface Props {
  preset: Group['coverPreset'];
  customUrl?: string;
  onEdit?: () => void;
}

export function CoverBanner({ preset, customUrl, onEdit }: Props) {
  return (
    <div className="relative w-full h-36 sm:h-44 rounded-2xl overflow-hidden border border-[#E5ECE8] select-none">
      {customUrl ? (
        <img src={customUrl} alt="Group cover" className="w-full h-full object-cover" />
      ) : preset === 'goa-beach' ? (
        /* Scenic Tropical Coast Illustration matching Goa Trip cover */
        <svg viewBox="0 0 800 260" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
          <defs>
            <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#8DD4F4" />
              <stop offset="65%" stopColor="#D7F2FD" />
              <stop offset="100%" stopColor="#F5FAFC" />
            </linearGradient>
            <linearGradient id="sea" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#0284C7" />
              <stop offset="55%" stopColor="#0EA5E9" />
              <stop offset="100%" stopColor="#38BDF8" />
            </linearGradient>
            <linearGradient id="sand" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F3DFC1" />
              <stop offset="100%" stopColor="#DFBA86" />
            </linearGradient>
          </defs>
          <rect width="800" height="260" fill="url(#sky)" />
          <circle cx="640" cy="54" r="24" fill="#FFF7D6" opacity="0.9" />
          {/* Distant hills */}
          <path d="M0 120 Q160 88 340 112 T800 105 L800 140 L0 140 Z" fill="#5FA382" opacity="0.65" />
          {/* Ocean */}
          <rect y="122" width="800" height="72" fill="url(#sea)" />
          {/* White foam wave */}
          <path d="M0 182 Q120 170 250 185 T540 182 T800 172 L800 200 L0 200 Z" fill="#FFFFFF" opacity="0.72" />
          {/* Golden beach */}
          <path d="M0 190 Q240 175 490 194 T800 180 L800 260 L0 260 Z" fill="url(#sand)" />
          {/* Lush palm trees right side */}
          <path d="M620 200 Q608 135 585 88" stroke="#6B4423" strokeWidth="9" fill="none" strokeLinecap="round" />
          <path d="M705 215 Q700 145 718 92" stroke="#5C3A1E" strokeWidth="10" fill="none" strokeLinecap="round" />
          <g fill="#15803D">
            <ellipse cx="556" cy="86" rx="34" ry="9" transform="rotate(-18 556 86)" />
            <ellipse cx="614" cy="84" rx="34" ry="9" transform="rotate(15 614 84)" />
            <ellipse cx="585" cy="70" rx="28" ry="8" transform="rotate(-48 585 70)" />
            <ellipse cx="690" cy="90" rx="38" ry="10" transform="rotate(-14 690 90)" />
            <ellipse cx="752" cy="95" rx="38" ry="10" transform="rotate(20 752 95)" />
            <ellipse cx="722" cy="72" rx="30" ry="9" transform="rotate(-40 722 72)" />
          </g>
          {/* Beach hut silhouette */}
          <path d="M472 162 L526 162 L500 140 Z" fill="#B45309" />
          <rect x="480" y="162" width="38" height="22" fill="#D97706" opacity="0.9" />
        </svg>
      ) : preset === 'city-flat' ? (
        <svg viewBox="0 0 800 260" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
          <defs>
            <linearGradient id="flatBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#E6F4EC" />
              <stop offset="100%" stopColor="#CBEAD8" />
            </linearGradient>
          </defs>
          <rect width="800" height="260" fill="url(#flatBg)" />
          <rect x="70" y="95" width="95" height="165" rx="8" fill="#15803D" opacity="0.18" />
          <rect x="190" y="65" width="120" height="195" rx="8" fill="#0F9D58" opacity="0.22" />
          <rect x="340" y="110" width="110" height="150" rx="8" fill="#0F766E" opacity="0.18" />
          <rect x="480" y="75" width="135" height="185" rx="8" fill="#0F9D58" opacity="0.26" />
          <rect x="645" y="120" width="90" height="140" rx="8" fill="#15803D" opacity="0.16" />
        </svg>
      ) : preset === 'mountain-trip' ? (
        <svg viewBox="0 0 800 260" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
          <rect width="800" height="260" fill="#DBEAFE" />
          <path d="M0 260 L180 85 L360 260 Z" fill="#0F766E" opacity="0.65" />
          <path d="M240 260 L470 55 L700 260 Z" fill="#0F9D58" opacity="0.75" />
          <path d="M470 55 L425 110 L515 110 Z" fill="#FFFFFF" opacity="0.9" />
          <path d="M510 260 L670 110 L820 260 Z" fill="#15803D" opacity="0.55" />
        </svg>
      ) : (
        <svg viewBox="0 0 800 260" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
          <rect width="800" height="260" fill="#ECFDF5" />
          <circle cx="140" cy="130" r="95" fill="#10B981" opacity="0.14" />
          <circle cx="650" cy="110" r="120" fill="#F59E0B" opacity="0.14" />
          <circle cx="410" cy="210" r="110" fill="#0F9D58" opacity="0.12" />
        </svg>
      )}

      {onEdit && (
        <button
          onClick={onEdit}
          className="absolute bottom-3 right-3 px-3 py-1.5 rounded-full bg-white/95 hover:bg-white text-[#111827] text-xs font-semibold shadow-sm border border-black/10 flex items-center gap-1.5 cursor-pointer"
        >
          <Camera className="w-3.5 h-3.5" /> Edit
        </button>
      )}
    </div>
  );
}

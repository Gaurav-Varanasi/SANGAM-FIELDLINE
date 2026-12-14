import { useState } from 'react';
import sangamLogoSrc from '../assets/images/sangam_pharma_logo_1796481369518.jpg';
import { COMPANY_PROFILE } from '../data/companyProfile';

interface CompanyLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<CompanyLogoProps['size']>, string> = {
  sm: 'w-8 h-8 rounded-lg',
  md: 'w-10 h-10 rounded-lg',
  lg: 'w-14 h-14 rounded-xl',
};

export function CompanyLogo({ size = 'md', className = '' }: CompanyLogoProps) {
  const [imageError, setImageError] = useState(false);

  if (imageError) {
    return (
      <div
        aria-label={`${COMPANY_PROFILE.name} logo`}
        className={`${SIZE_CLASSES[size]} ${className} bg-white border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden`}
      >
        <svg
          viewBox="0 0 36 36"
          className="w-3/4 h-3/4"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M14 6h8v8h8v8h-8v8h-8v-8H6v-8h8V6Z"
            stroke="#0f172a"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path
            d="M11 25c3.5 2 10.5 2 12-2.5 1.2-3.6-2.8-5.2-6-6.5-3.2-1.3-5.8-2.8-4.5-6 1.2-3 7-3.5 12-1"
            stroke="#0d9488"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </svg>
      </div>
    );
  }

  return (
    <div
      className={`${SIZE_CLASSES[size]} ${className} bg-white border border-slate-200/90 flex items-center justify-center shrink-0 overflow-hidden`}
    >
      <img
        src={sangamLogoSrc}
        alt={`${COMPANY_PROFILE.name} logo`}
        referrerPolicy="no-referrer"
        onError={() => setImageError(true)}
        className="w-full h-full object-contain p-0.5"
      />
    </div>
  );
}

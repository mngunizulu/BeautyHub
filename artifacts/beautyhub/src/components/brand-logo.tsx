const asset = import.meta.env.BASE_URL + 'bookity-logo.png';

export function BrandLogo({ className = '', light = false }: { className?: string; light?: boolean }) {
  // Keep the supplied artwork intact and frame out the transparent outer margin.
  return <span className={`relative block aspect-[1890/490] shrink-0 overflow-hidden ${className}`}>
    <img src={asset} alt="Bookity" width={2172} height={724}
      className={`absolute -left-[7.9%] -top-[26%] w-[115%] max-w-none ${light ? 'brightness-0 invert' : ''}`} />
  </span>;
}

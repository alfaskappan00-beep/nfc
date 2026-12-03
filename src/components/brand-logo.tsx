export default function BrandLogo({ className = '', label = 'BRANCH REVIEWS' }: { className?: string; label?: string }) {
  return <a href="/" className={`product-logo ${className}`} aria-label="Chick Buck Branch Reviews home">
    <img className="product-logo-image" src="/chick-buck-logo.png" alt="Chick Buck" />
    <span className="product-logo-caption">{label}</span>
  </a>;
}

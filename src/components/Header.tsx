import React, { useState, useEffect } from 'react';
import { Menu } from 'lucide-react';


interface HeaderProps {
  onOpenMobileNav: () => void;
  onOpenQuiz: () => void;
}

const Header: React.FC<HeaderProps> = ({ onOpenMobileNav, onOpenQuiz }) => {
  const [isScrolled, setIsScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 50);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      style={{ top: 'var(--banner-h, 40px)' }}
      className={`fixed w-full z-50 top-0 transition-all duration-500 ${
        isScrolled ? 'bg-ivory/95 backdrop-blur-md py-4 shadow-sm' : 'bg-transparent py-6'
      }`}
    >
      <div className="container mx-auto px-6 flex justify-between items-center">
        {/* Logo */}
        <div className="text-2xl font-extrabold tracking-tight text-primary flex-shrink-0">
          DR. HAUWA
        </div>

        {/* Desktop Nav - Pill Shape */}
        <nav className="hidden lg:flex items-center bg-primary rounded-full px-8 py-3 gap-8 shadow-lg">
          <a href="#about" className="text-ivory hover:text-accent font-medium text-sm transition-colors">About</a>
          <a href="#expertise" className="text-ivory hover:text-accent font-medium text-sm transition-colors">Expertise</a>
          <a href="/opportunities/" className="text-ivory hover:text-accent font-medium text-sm transition-colors">Opportunities</a>
          <a href="/ai-training/" className="text-ivory hover:text-accent font-medium text-sm transition-colors">AI Training</a>
          <a href="/diaspora-wealth-network/" className="text-ivory hover:text-accent font-medium text-sm transition-colors">DWN</a>
          <a href="/community/" className="text-ivory hover:text-accent font-medium text-sm transition-colors">Community</a>
          <a href="/blog/" className="text-ivory hover:text-accent font-medium text-sm transition-colors">Blog</a>
        </nav>

        {/* Desktop CTA & Mobile Hamburger */}
        <div className="flex items-center gap-4 flex-shrink-0">
          <div className="hidden md:block">
            <a 
              href="https://selfany.com/thedwn" data-offer-id="dwn-membership" data-cta="header_join_dwn" target="_blank" rel="noreferrer"
              className="bg-accent text-primary font-bold px-8 py-3 rounded-full hover:scale-105 transition-transform text-sm shadow-lg block"
            >
              Join DWN
            </a>
          </div>
          
          {/* Mobile Menu Toggle */}
          <button 
            onClick={onOpenMobileNav}
            aria-label="Open navigation"
            className="lg:hidden text-primary p-2 hover:bg-primary/5 rounded-full transition-colors"
          >
            <Menu size={28} />
          </button>
        </div>
      </div>
    </header>
  );
};

export default Header;

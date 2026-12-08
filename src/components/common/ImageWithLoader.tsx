import { useState } from "react";
import { motion } from "framer-motion";
import "./ImageWithLoader.css";

interface ImageWithLoaderProps {
  src: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  thumbnail?: string;
  onLoad?: () => void;
  onError?: () => void;
}

export default function ImageWithLoader({
  src,
  alt,
  className = "",
  style,
  thumbnail,
  onLoad,
  onError,
}: ImageWithLoaderProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [currentSrc, setCurrentSrc] = useState(thumbnail || src);

  const handleLoad = () => {
    setIsLoading(false);
    // If we loaded thumbnail, now load full image
    if (thumbnail && currentSrc === thumbnail) {
      setCurrentSrc(src);
    } else {
      onLoad?.();
    }
  };

  const handleError = () => {
    setHasError(true);
    setIsLoading(false);
    // Try fallback to thumbnail if main image fails
    if (thumbnail && currentSrc !== thumbnail) {
      setCurrentSrc(thumbnail);
      setHasError(false);
      setIsLoading(true);
    } else {
      onError?.();
    }
  };

  return (
    <div className={`image-with-loader ${className}`} style={style}>
      {/* Loading Shimmer */}
      {isLoading && (
        <div className="image-loader-shimmer" aria-hidden="true">
          <div className="shimmer-wave" />
        </div>
      )}

      {/* Error State */}
      {hasError && (
        <div className="image-loader-error">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span>Failed to load</span>
        </div>
      )}

      {/* Actual Image */}
      {!hasError && (
        <motion.img
          src={currentSrc}
          alt={alt}
          className="image-loader-img"
          onLoad={handleLoad}
          onError={handleError}
          initial={{ opacity: 0 }}
          animate={{ opacity: isLoading ? 0 : 1 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        />
      )}
    </div>
  );
}

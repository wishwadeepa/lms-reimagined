import {getBackdropById} from '../lib/backdrop';

interface BackdropLayerProps {
  backdropId: string;
  dark: boolean;
}

export function BackdropLayer({backdropId, dark}: BackdropLayerProps) {
  const backdrop = getBackdropById(backdropId);
  const showImage = Boolean(backdrop.imageUrl && (backdrop.isCustomPhoto || !dark));

  return (
    <>
      {showImage ? (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-0 bg-cover bg-center bg-no-repeat transition-opacity duration-500 ${
            backdrop.isCustomPhoto ? 'opacity-100' : 'opacity-85'
          }`}
          style={{backgroundImage: `url(${backdrop.imageUrl})`}}
        />
      ) : null}

      {backdrop.isCustomPhoto ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 bg-transparent transition-colors duration-500"
        />
      ) : (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none fixed -left-28 top-12 z-0 h-[480px] w-[480px] rounded-full bg-sky-400/24 blur-[120px] dark:bg-sky-400/28"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none fixed -right-24 top-[28%] z-0 h-[520px] w-[520px] rounded-full bg-teal-300/24 blur-[130px] dark:bg-teal-300/22"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none fixed bottom-0 left-[32%] z-0 h-[420px] w-[420px] rounded-full bg-indigo-200/26 blur-[120px] dark:bg-indigo-300/20"
          />
        </>
      )}
    </>
  );
}

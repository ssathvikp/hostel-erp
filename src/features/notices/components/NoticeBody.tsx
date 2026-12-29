import { Translatable } from "@/components/Translatable";
import { english, type Translate } from "@/features/resident-home/i18n";

import { isPdf } from "../options";

/** A notice's message and file, the same for the owner and for residents. */
export function NoticeBody({
  title,
  body,
  filePath,
  fileUrl,
  t = english,
  language,
}: {
  title: string;
  body: string | null;
  filePath: string | null;
  fileUrl: string | null;
  t?: Translate;
  /** The reader's language, where it is known. */
  language?: string;
}) {
  return (
    <div className="space-y-3">
      {body && (
        <Translatable
          text={body}
          language={language}
          className="text-sm break-words whitespace-pre-line text-slate-700"
        />
      )}
      {filePath &&
        (!fileUrl ? (
          <p className="text-sm text-slate-600">
            {t("The file could not be loaded. Refresh the page.")}
          </p>
        ) : isPdf(filePath) ? (
          <a
            href={fileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-sm font-medium text-brand-700 underline"
          >
            {t("Open the PDF: {title}", { title })}
          </a>
        ) : (
          <a href={fileUrl} target="_blank" rel="noopener noreferrer" className="block">
            {/* A private, short-lived link: the image optimiser must not cache it. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={fileUrl}
              alt={t("Photo for {title}. Opens full size.", { title })}
              className="max-h-96 w-auto max-w-full rounded-md border border-slate-200"
            />
          </a>
        ))}
    </div>
  );
}

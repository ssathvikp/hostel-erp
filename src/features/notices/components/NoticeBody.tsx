import { isPdf } from "../options";

/** A notice's message and file, the same for the owner and for residents. */
export function NoticeBody({
  title,
  body,
  filePath,
  fileUrl,
}: {
  title: string;
  body: string | null;
  filePath: string | null;
  fileUrl: string | null;
}) {
  return (
    <div className="space-y-3">
      {body && <p className="text-sm break-words whitespace-pre-line text-slate-700">{body}</p>}
      {filePath &&
        (!fileUrl ? (
          <p className="text-sm text-slate-600">The file could not be loaded. Refresh the page.</p>
        ) : isPdf(filePath) ? (
          <a
            href={fileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-sm font-medium text-brand-700 underline"
          >
            Open the PDF: {title}
          </a>
        ) : (
          <a href={fileUrl} target="_blank" rel="noopener noreferrer" className="block">
            {/* A private, short-lived link: the image optimiser must not cache it. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={fileUrl}
              alt={`Photo for ${title}. Opens full size.`}
              className="max-h-96 w-auto max-w-full rounded-md border border-slate-200"
            />
          </a>
        ))}
    </div>
  );
}

import { Translatable } from "@/components/Translatable";
import {
  dateFormats,
  english,
  type DateFormats,
  type Translate,
} from "@/features/resident-home/i18n";
import { cn } from "@/lib/cn";

import type { ConversationMessage } from "../options";

/** A conversation, oldest first. The reader's own messages are on the right. */
export function MessageList({
  messages,
  reader,
  otherName,
  t = english,
  dates = dateFormats("en"),
  language,
}: {
  messages: readonly ConversationMessage[];
  reader: ConversationMessage["sender"];
  /** What to call the other side when a message carries no name. */
  otherName: string;
  t?: Translate;
  dates?: DateFormats;
  /** The reader's language, where it is known. */
  language?: string;
}) {
  return (
    <ol aria-label={t("Messages")} className="space-y-3">
      {messages.map((message) => {
        const own = message.sender === reader;
        const name = own && reader === "resident" ? t("You") : (message.senderName ?? otherName);
        return (
          <li key={message.id} className={cn("flex", own && "justify-end")}>
            <div
              className={cn(
                "max-w-[85%] space-y-2 rounded-lg px-3.5 py-2.5",
                own ? "rounded-br-none bg-brand-100" : "rounded-bl-none bg-white",
              )}
            >
              <Translatable
                text={message.body}
                own={own}
                language={language}
                className="text-sm break-words whitespace-pre-line text-slate-900"
              />
              {message.photoUrl && (
                <a href={message.photoUrl} target="_blank" rel="noreferrer" className="block">
                  {/* A short-lived signed link, so the image optimiser cannot cache it. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={message.photoUrl}
                    alt={t("Photo from {name}", { name })}
                    className="max-h-64 rounded-md"
                  />
                </a>
              )}
              <p className="text-xs text-slate-600">
                {name}, {dates.time(message.createdAt)}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

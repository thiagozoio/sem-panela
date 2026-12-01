"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { linkify, type Announcement } from "@/lib/announcements";
import { dismissAnnouncement } from "@/lib/announcement-actions";

export function AnnouncementCard({ announcement, preview = false }: { announcement: Announcement; preview?: boolean }) {
  const [hidden, setHidden] = useState(false);
  const [, startTransition] = useTransition();
  const router = useRouter();
  if (hidden) return null;

  function close() {
    setHidden(true);
    if (preview) return;
    startTransition(async () => {
      await dismissAnnouncement(announcement.id);
      // Se houver outro recado ainda não fechado, ele aparece no lugar.
      router.refresh();
    });
  }

  return (
    <div role="status" className={`relative rounded-2xl bg-pitch-50 p-3 ${preview ? "" : "pr-10"} text-sm text-pitch-900 ring-1 ring-pitch-100`}>
      <p className="font-semibold">📣 {announcement.title}</p>
      {announcement.body && (
        <p className="mt-1 whitespace-pre-line break-words">
          {linkify(announcement.body).map((part, i) =>
            part.href ? (
              <a key={i} href={part.href} target="_blank" rel="noreferrer" className="font-semibold underline">
                {part.text}
              </a>
            ) : (
              <span key={i}>{part.text}</span>
            ),
          )}
        </p>
      )}
      {!preview && (
      <button
        type="button"
        onClick={close}
        aria-label="Fechar recado"
        className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full text-lg leading-none opacity-70 hover:bg-pitch-100 hover:opacity-100"
      >
        ×
      </button>
      )}
    </div>
  );
}

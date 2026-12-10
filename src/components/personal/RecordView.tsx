"use client";

import { useEffect } from "react";
import { recordView, type StoryRef } from "@/lib/personal";

/** Adds the story to "Recently viewed" in this browser. Renders nothing. */
export default function RecordView({ story }: { story: Omit<StoryRef, "at"> }) {
  const { id, title, section, image } = story;
  useEffect(() => {
    recordView({ id, title, section, image });
  }, [id, title, section, image]);
  return null;
}

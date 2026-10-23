"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import BookmarkPreview from "@/components/dashboard/preview/BookmarkPreview";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";

export default function BookmarkPreviewPage(props: {
  params: Promise<{ bookmarkId: string }>;
}) {
  const params = use(props.params);
  const router = useRouter();

  const [open, setOpen] = useState(true);

  const setOpenWithRouter = (value: boolean) => {
    setOpen(value);
    if (!value) {
      router.back();
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpenWithRouter}>
      <VisuallyHidden>
        <DialogHeader>
          <DialogTitle>Preview</DialogTitle>
        </DialogHeader>
      </VisuallyHidden>
      <DialogContent
        className="flex h-[95dvh] max-w-[96%] flex-col gap-0 overflow-hidden rounded-xl p-0 sm:h-[90%] sm:max-w-[90%]"
        hideCloseBtn={true}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div className="flex-none border-b px-3 py-1">
          <Button
            variant="ghost"
            className="min-h-11"
            onClick={() => setOpenWithRouter(false)}
          >
            <ArrowLeft className="size-4" />내 서재로
          </Button>
        </div>
        <div className="min-h-0 flex-1">
          <BookmarkPreview
            bookmarkId={params.bookmarkId}
            onClose={() => setOpenWithRouter(false)}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

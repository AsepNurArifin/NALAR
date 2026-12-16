"use client";

import * as React from "react";
import {
  FolderOpenIcon,
  GlobeIcon,
  LoaderCircleIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  ShieldQuestionIcon,
  TerminalIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  describePermission,
  type PermissionCopy,
} from "@/lib/opencode/permissions";
import type { PermissionReply, PermissionRequest } from "@/lib/opencode/types";
import { cn } from "@/lib/utils";

function RiskIcon({ permission, risk }: { permission: string; risk: PermissionCopy["risk"] }) {
  const className = "size-4";
  if (permission === "bash") return <TerminalIcon className={className} />;
  if (permission === "external_directory") return <FolderOpenIcon className={className} />;
  if (permission === "webfetch" || permission === "websearch") return <GlobeIcon className={className} />;
  if (risk === "high") return <ShieldAlertIcon className={className} />;
  if (risk === "low") return <ShieldCheckIcon className={className} />;
  return <ShieldQuestionIcon className={className} />;
}

const RISK_STYLES: Record<PermissionCopy["risk"], { box: string; badge: string; label: string }> = {
  high: {
    box: "bg-danger-soft/60 text-danger",
    badge: "danger",
    label: "Risiko tinggi",
  },
  medium: {
    box: "bg-amber-soft text-amber",
    badge: "amber",
    label: "Perlu diperiksa",
  },
  low: {
    box: "bg-nalar-soft text-nalar-deep",
    badge: "default",
    label: "Risiko rendah",
  },
};

function PermissionDialogInner({
  request,
  remaining,
  onReply,
}: {
  request: PermissionRequest;
  remaining: number;
  onReply: (requestID: string, reply: PermissionReply) => Promise<void>;
}) {
  const [busy, setBusy] = React.useState<PermissionReply | null>(null);
  const copy = describePermission(request);
  const risk = RISK_STYLES[copy.risk];

  const reply = async (value: PermissionReply) => {
    if (busy) return;
    setBusy(value);
    try {
      await onReply(request.id, value);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open onOpenChange={() => undefined}>
      <DialogContent
        showCloseButton={false}
        className="max-w-lg gap-0 overflow-hidden p-0"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <div className="px-6 pt-6 pb-5">
          <div className="flex items-center gap-2">
            <Badge variant={risk.badge as "default" | "amber" | "danger"}>
              <RiskIcon permission={request.permission} risk={copy.risk} />
              {risk.label}
            </Badge>
            {remaining > 1 ? (
              <span className="text-[11.5px] text-ink-muted">
                Izin 1 dari {remaining}
              </span>
            ) : null}
          </div>

          <div className="mt-4 flex items-start gap-3.5">
            <span
              className={cn(
                "flex size-11 shrink-0 items-center justify-center rounded-2xl",
                risk.box,
              )}
            >
              <RiskIcon permission={request.permission} risk={copy.risk} />
            </span>
            <div className="min-w-0">
              <DialogTitle>{copy.title}</DialogTitle>
              <DialogDescription className="mt-1.5">{copy.description}</DialogDescription>
            </div>
          </div>

          <div className="mt-5">
            <p className="label-caps text-ink-muted">{copy.subjectLabel}</p>
            <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-line bg-paper p-2.5">
              {copy.subjects.map((subject, index) => (
                <pre
                  key={index}
                  className="rounded-lg bg-paper-raised/70 px-2.5 py-2 font-mono text-[11.5px] leading-relaxed break-words whitespace-pre-wrap text-ink-soft"
                >
                  {subject}
                </pre>
              ))}
            </div>
          </div>

          {copy.risk === "high" ? (
            <p className="mt-4 rounded-xl border border-amber/25 bg-amber-soft/50 px-3 py-2.5 text-[12px] leading-relaxed text-ink-soft">
              Izin OpenCode bukan kotak pasir. Perintah yang disetujui dapat menyentuh file
              di luar folder Nalar. Jangan setujui perintah yang tidak kamu pahami.
            </p>
          ) : null}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-line bg-paper/70 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="outline"
            autoFocus
            disabled={busy !== null}
            onClick={() => void reply("reject")}
            className="border-line-strong sm:min-w-24"
          >
            {busy === "reject" ? <LoaderCircleIcon className="size-4 animate-spin" /> : null}
            {copy.reject}
          </Button>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {copy.allowAlways ? (
              <Button
                type="button"
                variant="secondary"
                disabled={busy !== null}
                onClick={() => void reply("always")}
                className="text-[13px]"
              >
                {busy === "always" ? <LoaderCircleIcon className="size-4 animate-spin" /> : null}
                {copy.allowAlways}
              </Button>
            ) : null}
            <Button
              type="button"
              disabled={busy !== null}
              onClick={() => void reply("once")}
            >
              {busy === "once" ? <LoaderCircleIcon className="size-4 animate-spin" /> : null}
              {copy.allowOnce}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function PermissionDialog({
  permissions,
  onReply,
}: {
  permissions: PermissionRequest[];
  onReply: (requestID: string, reply: PermissionReply) => Promise<void>;
}) {
  const request = permissions[0];
  if (!request) return null;
  return (
    <PermissionDialogInner
      key={request.id}
      request={request}
      remaining={permissions.length}
      onReply={onReply}
    />
  );
}

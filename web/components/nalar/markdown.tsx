"use client";

import * as React from "react";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { CheckIcon, CopyIcon, DownloadIcon, ExternalLinkIcon } from "lucide-react";

import { AuthImage } from "@/components/nalar/auth-image";
import { useFileAccess } from "@/components/nalar/file-access";
import { workspacePathFromUrl } from "@/lib/files";
import { cn } from "@/lib/utils";

function textFromChildren(children: React.ReactNode): string {
  if (typeof children === "string") return children;
  if (typeof children === "number") return String(children);
  if (Array.isArray(children)) return children.map(textFromChildren).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(children)) {
    return textFromChildren(children.props.children);
  }
  return "";
}

function CodeBlock({ children }: { children: React.ReactNode }) {
  const [copied, setCopied] = React.useState(false);
  const text = textFromChildren(children).replace(/\n$/, "");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Abaikan; pengguna masih bisa memilih teks manual.
    }
  };

  return (
    <div className="group/code relative">
      <button
        type="button"
        onClick={copy}
        className="absolute top-2 right-2 z-10 flex items-center gap-1 rounded-md border border-white/10 bg-white/8 px-2 py-1 text-[11px] text-white/65 opacity-0 transition-opacity group-hover/code:opacity-100 focus-visible:opacity-100 hover:text-white"
      >
        {copied ? <CheckIcon className="size-3" /> : <CopyIcon className="size-3" />}
        {copied ? "Tersalin" : "Salin"}
      </button>
      <pre>{children}</pre>
    </div>
  );
}

function WorkspaceLink({
  path,
  children,
}: {
  path: string;
  children: React.ReactNode;
}) {
  const { download } = useFileAccess();
  return (
    <button
      type="button"
      onClick={() => void download(path)}
      className="inline-flex items-center gap-1 text-nalar-deep underline decoration-[#9fbfae] underline-offset-[3px] hover:decoration-nalar"
      title={`Unduh ${path}`}
    >
      {children}
      <DownloadIcon className="size-3" />
    </button>
  );
}

function MarkdownLink({
  href,
  children,
}: {
  href?: string;
  children: React.ReactNode;
}) {
  if (!href) return <span>{children}</span>;
  const workspacePath = workspacePathFromUrl(href);
  if (workspacePath) return <WorkspaceLink path={workspacePath}>{children}</WorkspaceLink>;
  if (/^https?:\/\//i.test(href) || /^mailto:/i.test(href)) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow">
        {children}
        <ExternalLinkIcon className="ml-0.5 inline size-3 opacity-60" />
      </a>
    );
  }
  return <span>{children}</span>;
}

export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("md-body", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url) => {
          const workspace = workspacePathFromUrl(url);
          if (workspace) return workspace;
          const safe = defaultUrlTransform(url);
          if (/^(https?:|mailto:|#)/i.test(safe)) return safe;
          return "";
        }}
        components={{
          a: ({ href, children: linkChildren }) => (
            <MarkdownLink href={href}>{linkChildren}</MarkdownLink>
          ),
          img: ({ src, alt }) => {
            if (!src || typeof src !== "string") return null;
            const path = workspacePathFromUrl(src);
            if (path) return <AuthImage path={path} alt={alt ?? path} />;
            return (
              <span className="text-xs text-ink-muted">
                Gambar eksternal diblokir demi privasi.
              </span>
            );
          },
          pre: ({ children: preChildren }) => <CodeBlock>{preChildren}</CodeBlock>,
          table: ({ children: tableChildren }) => (
            <div className="overflow-x-auto">
              <table>{tableChildren}</table>
            </div>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

"use client";

import * as React from "react";
import { HelpCircleIcon, LoaderCircleIcon, SendIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { QuestionAnswer, QuestionRequest } from "@/lib/opencode/types";
import { cn } from "@/lib/utils";

interface QuestionState {
  selected: string[];
  useCustom: boolean;
  custom: string;
}

function answerFor(state: QuestionState, multiple: boolean): string[] {
  const custom = state.custom.trim();
  if (!multiple) {
    if (state.useCustom) return custom ? [custom] : [];
    return state.selected.slice(0, 1).filter(Boolean);
  }
  const values = [...state.selected];
  if (custom) values.push(custom);
  return values;
}

function initialState(request: QuestionRequest): QuestionState[] {
  return request.questions.map(() => ({ selected: [], useCustom: false, custom: "" }));
}

function QuestionDialogInner({
  request,
  onReply,
  onReject,
}: {
  request: QuestionRequest;
  onReply: (requestID: string, answers: QuestionAnswer[]) => Promise<void>;
  onReject: (requestID: string) => Promise<void>;
}) {
  const [states, setStates] = React.useState<QuestionState[]>(() => initialState(request));
  const [busy, setBusy] = React.useState<"send" | "skip" | null>(null);

  const update = (index: number, patch: Partial<QuestionState>) => {
    setStates((current) =>
      current.map((state, stateIndex) =>
        stateIndex === index ? { ...state, ...patch } : state,
      ),
    );
  };

  const computed = request.questions.map((question, index) =>
    answerFor(states[index], question.multiple === true),
  );
  const ready = computed.every((answers) => answers.length > 0);

  const submit = async () => {
    if (!ready || busy) return;
    setBusy("send");
    try {
      await onReply(request.id, computed);
    } finally {
      setBusy(null);
    }
  };

  const skip = async () => {
    if (busy) return;
    setBusy("skip");
    try {
      await onReject(request.id);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open onOpenChange={() => undefined}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[88dvh] max-w-xl gap-0 overflow-hidden p-0"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <div className="border-b border-line px-6 pt-6 pb-4">
          <div className="flex items-start gap-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-amber-soft text-amber">
              <HelpCircleIcon className="size-[18px]" />
            </span>
            <div className="min-w-0">
              <DialogTitle>Nalar butuh jawabanmu</DialogTitle>
              <DialogDescription className="mt-1">
                Sebelum melanjutkan, Nalar menanyakan beberapa hal. Pilih salah satu
                jawaban atau tulis sendiri.
              </DialogDescription>
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {request.questions.map((question, index) => {
            const state = states[index];
            const multiple = question.multiple === true;
            const allowCustom = question.custom !== false;
            const options = question.options ?? [];
            const customValue = "__nalar_custom__";

            return (
              <fieldset key={index} className="min-w-0">
                <legend className="mb-1.5 flex flex-wrap items-center gap-2">
                  {question.header ? (
                    <span className="label-caps rounded-full bg-nalar-soft px-2 py-0.5 text-nalar-deep">
                      {question.header}
                    </span>
                  ) : null}
                  {multiple ? (
                    <span className="text-[11px] text-ink-muted">Boleh pilih lebih dari satu</span>
                  ) : null}
                </legend>
                <p className="text-[14.5px] leading-relaxed font-medium text-ink">
                  {question.question}
                </p>

                {options.length > 0 ? (
                  multiple ? (
                    <div className="mt-3 space-y-2">
                      {options.map((option) => {
                        const checked = state.selected.includes(option.label);
                        return (
                          <label
                            key={option.label}
                            className={cn(
                              "flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 transition-colors",
                              checked
                                ? "border-nalar/45 bg-nalar-soft/45"
                                : "border-line bg-paper hover:border-line-strong hover:bg-paper-raised",
                            )}
                          >
                            <Checkbox
                              checked={checked}
                              className="mt-0.5"
                              onCheckedChange={(value) => {
                                const next = value === true
                                  ? [...state.selected, option.label]
                                  : state.selected.filter((label) => label !== option.label);
                                update(index, { selected: next });
                              }}
                            />
                            <span className="min-w-0">
                              <span className="block text-[13.5px] font-medium text-ink">
                                {option.label}
                              </span>
                              {option.description ? (
                                <span className="mt-0.5 block text-[12px] leading-relaxed text-ink-muted">
                                  {option.description}
                                </span>
                              ) : null}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <RadioGroup
                      value={state.useCustom ? customValue : (state.selected[0] ?? "")}
                      onValueChange={(value) => {
                        if (value === customValue) {
                          update(index, { useCustom: true, selected: [] });
                        } else {
                          update(index, { useCustom: false, selected: [value] });
                        }
                      }}
                      className="mt-3 gap-2"
                    >
                      {options.map((option) => {
                        const id = `${request.id}-${index}-${option.label.replace(/\s+/g, "-")}`;
                        const checked = !state.useCustom && state.selected[0] === option.label;
                        return (
                          <label
                            key={option.label}
                            htmlFor={id}
                            className={cn(
                              "flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 transition-colors",
                              checked
                                ? "border-nalar/45 bg-nalar-soft/45"
                                : "border-line bg-paper hover:border-line-strong hover:bg-paper-raised",
                            )}
                          >
                            <RadioGroupItem id={id} value={option.label} className="mt-0.5" />
                            <span className="min-w-0">
                              <span className="block text-[13.5px] font-medium text-ink">
                                {option.label}
                              </span>
                              {option.description ? (
                                <span className="mt-0.5 block text-[12px] leading-relaxed text-ink-muted">
                                  {option.description}
                                </span>
                              ) : null}
                            </span>
                          </label>
                        );
                      })}
                      {allowCustom ? (
                        <label
                          htmlFor={`${request.id}-${index}-custom`}
                          className={cn(
                            "flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 transition-colors",
                            state.useCustom
                              ? "border-nalar/45 bg-nalar-soft/45"
                              : "border-line bg-paper hover:border-line-strong hover:bg-paper-raised",
                          )}
                        >
                          <RadioGroupItem
                            id={`${request.id}-${index}-custom`}
                            value={customValue}
                            className="mt-0.5"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[13.5px] font-medium text-ink">
                              Tulis jawaban sendiri
                            </span>
                            {state.useCustom ? (
                              <Input
                                value={state.custom}
                                onChange={(event) =>
                                  update(index, { custom: event.target.value })
                                }
                                onClick={(event) => event.stopPropagation()}
                                onFocus={(event) => event.stopPropagation()}
                                placeholder="Tulis jawabanmu di sini…"
                                className="mt-2 h-9 bg-paper-raised text-[13px]"
                                autoFocus
                              />
                            ) : null}
                          </span>
                        </label>
                      ) : null}
                    </RadioGroup>
                  )
                ) : null}

                {allowCustom && (multiple || options.length === 0) ? (
                  <div className="mt-3">
                    {multiple && options.length > 0 ? (
                      <p className="mb-1.5 text-[12px] font-medium text-ink-soft">
                        Tambahan jawaban sendiri (opsional)
                      </p>
                    ) : null}
                    <Input
                      value={state.custom}
                      onChange={(event) => update(index, { custom: event.target.value })}
                      placeholder="Tulis jawabanmu di sini…"
                      className="h-10 text-[13.5px]"
                    />
                  </div>
                ) : null}
              </fieldset>
            );
          })}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-line bg-paper/70 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            disabled={busy !== null}
            onClick={() => void skip()}
            className="text-ink-muted"
          >
            {busy === "skip" ? <LoaderCircleIcon className="size-4 animate-spin" /> : null}
            Lewati pertanyaan
          </Button>
          <Button type="button" disabled={!ready || busy !== null} onClick={() => void submit()}>
            {busy === "send" ? (
              <LoaderCircleIcon className="size-4 animate-spin" />
            ) : (
              <SendIcon className="size-4" />
            )}
            Kirim jawaban
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function QuestionDialog({
  questions,
  onReply,
  onReject,
}: {
  questions: QuestionRequest[];
  onReply: (requestID: string, answers: QuestionAnswer[]) => Promise<void>;
  onReject: (requestID: string) => Promise<void>;
}) {
  const request = questions[0];
  if (!request) return null;
  return (
    <QuestionDialogInner
      key={request.id}
      request={request}
      onReply={onReply}
      onReject={onReject}
    />
  );
}

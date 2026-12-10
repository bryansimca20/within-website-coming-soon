"use client";

import { useEffect, useId, useState } from "react";

import { BrandRequiredMark } from "@/components/brand/BrandRequiredMark";
import type { IBiteshipArea } from "@/services/biteship.service";

import { SampleContactLine } from "./SampleContactLine";
import { SAMPLE_COPY } from "./utils/sample-copy";
import type { ISampleStepProps } from "./utils/sample-form-types";

const { delivery, shipping } = SAMPLE_COPY;

/** Indonesian postal codes are five digits; searching on the full code returns the right area. */
const MIN_QUERY = 5;
const DEBOUNCE_MS = 400;

/** Area autocomplete: type three characters, pause, pick one. A pick fills the five address fields. */
export function SampleAreaSearch({ values, errors, onChange }: ISampleStepProps) {
  const [query, setQuery] = useState("");
  const [areas, setAreas] = useState<IBiteshipArea[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  /** True when the last search failed on our side, so the list offers a retry instead of "no area". */
  const [hasFailed, setHasFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const inputId = useId();
  const error = errors.areaId ?? errors.postalCode;
  const trimmed = query.trim();

  useEffect(() => {
    if (trimmed.length < MIN_QUERY) {
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const response = await fetch(`/api/sample/areas?q=${encodeURIComponent(trimmed)}`, { signal: controller.signal });
        if (!response.ok) throw new Error(`areas answered ${response.status}`);
        const payload: { areas?: IBiteshipArea[] } = await response.json();
        setAreas(payload.areas ?? []);
        setHasFailed(false);
      } catch {
        if (!controller.signal.aborted) {
          setAreas([]);
          setHasFailed(true);
        }
      } finally {
        if (!controller.signal.aborted) setIsSearching(false);
      }
    }, DEBOUNCE_MS);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [trimmed, attempt]);

  function pick(area: IBiteshipArea) {
    onChange({
      areaId: area.id,
      areaName: area.name,
      province: area.province,
      city: area.city,
      district: area.district,
      postalCode: area.postalCode,
      shippingFee: "",
      courierCompany: "",
      courierType: "",
      courierServiceName: "",
      shippingEta: "",
    });
    setQuery("");
    setAreas([]);
  }

  function clear() {
    onChange({
      areaId: "",
      areaName: "",
      province: "",
      city: "",
      district: "",
      postalCode: "",
      shippingFee: "",
      courierCompany: "",
      courierType: "",
      courierServiceName: "",
      shippingEta: "",
    });
  }

  if (values.areaId !== "") {
    return (
      <div className="flex items-start justify-between gap-4 border-b border-brand-muted pt-2 pb-2">
        <div className="flex flex-col gap-0.5">
          <span className="text-[13px] leading-[18px] text-brand-muted">
            {delivery.area}
            <BrandRequiredMark />
          </span>
          <span className="text-base leading-6">{values.areaName}</span>
        </div>
        <button type="button" onClick={clear} className="h-11 shrink-0 cursor-pointer px-1 text-[13px] font-semibold underline">
          {delivery.areaChange}
        </button>
      </div>
    );
  }

  const showList = trimmed.length >= MIN_QUERY;

  return (
    <div>
      <div className={error === undefined ? "border-b border-brand-muted pt-2 pb-1.5" : "border-b-2 border-brand-error pt-2 pb-[5px]"}>
        <label htmlFor={inputId} className="text-[13px] leading-[18px] text-brand-muted">
          {delivery.postalCode}
          <BrandRequiredMark />
        </label>
        <input
          id={inputId}
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value.replace(/\D/g, "").slice(0, 5))}
          placeholder={delivery.areaPlaceholder}
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={5}
          required
          aria-invalid={error !== undefined}
          className="m-0 w-full appearance-none rounded-none border-0 bg-transparent px-0 py-1 text-base leading-6 outline-none placeholder:text-brand-muted"
        />
      </div>
      {showList && (
        <ul className="m-0 mt-1 max-h-[264px] list-none overflow-y-auto overscroll-contain border border-brand-ink p-0" aria-live="polite">
          {isSearching && areas.length === 0 && <li className="px-3 py-3 text-sm text-brand-muted">{delivery.areaSearching}</li>}
          {!isSearching && hasFailed && (
            <li className="flex flex-col items-start gap-1 px-3 py-3">
              <span className="text-sm font-semibold text-brand-error">{delivery.areaFailed}</span>
              <button type="button" onClick={() => setAttempt((count) => count + 1)} className="h-11 cursor-pointer text-[13px] font-semibold underline">
                {shipping.retry}
              </button>
              <SampleContactLine />
            </li>
          )}
          {!isSearching && !hasFailed && areas.length === 0 && <li className="px-3 py-3 text-sm text-brand-muted">{delivery.areaEmpty}</li>}
          {areas.map((area) => (
            <li key={area.id} className="border-b border-brand-mist last:border-b-0">
              <button
                type="button"
                onClick={() => pick(area)}
                className="block min-h-11 w-full cursor-pointer px-3 py-2.5 text-left text-[15px] leading-5 hover:bg-brand-mist focus-visible:bg-brand-mist focus-visible:outline-none"
              >
                {area.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error !== undefined && (
        <p role="alert" className="mt-1.5 mb-0 text-[13px] leading-[18px] font-semibold text-brand-error">
          {error}
        </p>
      )}
    </div>
  );
}

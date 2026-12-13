import { describe, expect, test, vi } from "vitest";

import {
  BiteshipService,
  isBookable,
  type IBiteshipOrderInput,
  type IBiteshipPricing,
  phaseForBiteshipStatus,
  SAMPLE_PARCEL,
  ShipmentPhase,
} from "./biteship.service";

function pricing(patch: Partial<IBiteshipPricing>): IBiteshipPricing {
  return {
    courier_code: "jne",
    courier_service_code: "reg",
    courier_name: "JNE",
    courier_service_name: "Reguler",
    price: 10000,
    shipment_duration_range: "2 - 3",
    shipment_duration_unit: "days",
    ...patch,
  };
}

describe("BiteshipService.pickCourierOptions", () => {
  test("drops zero and missing prices, sorts by price, keeps four", () => {
    const options = BiteshipService.pickCourierOptions([
      pricing({ courier_code: "a", price: 15000 }),
      pricing({ courier_code: "b", price: 0 }),
      pricing({ courier_code: "c", price: 9000 }),
      pricing({ courier_code: "d", price: undefined }),
      pricing({ courier_code: "e", price: 12000 }),
      pricing({ courier_code: "f", price: 11000 }),
      pricing({ courier_code: "g", price: 10000 }),
    ]);

    expect(options.map((option) => option.courierCompany)).toEqual(["c", "g", "f", "e"]);
    expect(options[0]).toMatchObject({
      courierCompany: "c",
      courierType: "reg",
      courierName: "JNE",
      serviceName: "Reguler",
      price: 13000,
      etaLabel: "2 to 3 days",
    });
  });
});

describe("BiteshipService.formatEta", () => {
  test("turns a range and unit into a sentence", () => {
    expect(BiteshipService.formatEta("2 - 3", "days")).toBe("2 to 3 days");
  });

  test("singularises one day", () => {
    expect(BiteshipService.formatEta("1", "days")).toBe("1 day");
  });

  test("falls back when nothing is known", () => {
    expect(BiteshipService.formatEta(undefined, undefined)).toBe("A few days");
  });
});

describe("BiteshipService.mapAreas", () => {
  test("reads the documented response shape", () => {
    const areas = BiteshipService.mapAreas({
      success: true,
      areas: [
        {
          id: "IDNP6IDNC148IDND843IDZ12250",
          name: "Pesanggrahan, Jakarta Selatan, DKI Jakarta. 12250",
          country_name: "Indonesia",
          country_code: "ID",
          administrative_division_level_1_name: "DKI Jakarta",
          administrative_division_level_1_type: "province",
          administrative_division_level_2_name: "Jakarta Selatan",
          administrative_division_level_2_type: "city",
          administrative_division_level_3_name: "Pesanggrahan",
          administrative_division_level_3_type: "district",
          postal_code: 12250,
        },
      ],
    });

    expect(areas).toEqual([
      {
        id: "IDNP6IDNC148IDND843IDZ12250",
        name: "Pesanggrahan, Jakarta Selatan, DKI Jakarta. 12250",
        province: "DKI Jakarta",
        city: "Jakarta Selatan",
        district: "Pesanggrahan",
        postalCode: "12250",
      },
    ]);
  });

  test("returns nothing for a malformed body", () => {
    expect(BiteshipService.mapAreas({ success: false })).toEqual([]);
  });
});

describe("BiteshipService.buildOrderPayload", () => {
  const input: IBiteshipOrderInput = {
    referenceId: "B01-042-1",
    courierCompany: "jne",
    courierType: "reg",
    deliveryType: "now",
    deliveryDate: null,
    deliveryTime: null,
    destination: {
      name: "Fanny Lie",
      phone: "+6281234567890",
      email: "fanny@example.com",
      address: "Jl. Sudirman 12",
      note: "Leave with security",
      areaId: "IDNP6IDNC148IDND843IDZ12250",
      postalCode: "12250",
    },
    origin: {
      contactName: "WITHIN",
      contactPhone: "+628111111111",
      address: "BSD office",
      areaId: "IDNP6IDNC151IDND1000IDZ15345",
      postalCode: "15345",
      note: null,
    },
  };

  test("maps the request onto Biteship's fields for an immediate pickup", () => {
    const payload = BiteshipService.buildOrderPayload(input);

    expect(payload).toMatchObject({
      reference_id: "B01-042-1",
      courier_company: "jne",
      courier_type: "reg",
      delivery_type: "now",
      origin_area_id: "IDNP6IDNC151IDND1000IDZ15345",
      origin_postal_code: 15345,
      destination_area_id: "IDNP6IDNC148IDND843IDZ12250",
      destination_postal_code: 12250,
      destination_contact_name: "Fanny Lie",
      destination_note: "Leave with security",
      items: [{ ...SAMPLE_PARCEL }],
    });
    expect(payload).not.toHaveProperty("delivery_date");
  });

  test("adds the date and time for a scheduled pickup", () => {
    const payload = BiteshipService.buildOrderPayload({
      ...input,
      deliveryType: "scheduled",
      deliveryDate: "2026-10-27",
      deliveryTime: "10:00",
    });

    expect(payload).toMatchObject({ delivery_type: "scheduled", delivery_date: "2026-10-27", delivery_time: "10:00" });
  });
});

describe("BiteshipService.mapOrder", () => {
  test("reads the order id, courier fields and history", () => {
    const order = BiteshipService.mapOrder({
      success: true,
      id: "5dd6da88f43bd430ecd5aa2e",
      status: "allocated",
      price: 10000,
      courier: {
        tracking_id: "trk",
        waybill_id: "JNE123",
        link: "https://track",
        history: [{ status: "confirmed", note: "Order confirmed", updated_at: "2026-10-27T10:00:00+07:00" }],
      },
    });

    expect(order).toEqual({
      id: "5dd6da88f43bd430ecd5aa2e",
      status: "allocated",
      trackingId: "trk",
      waybillId: "JNE123",
      trackingLink: "https://track",
      price: 10000,
      history: [{ status: "confirmed", note: "Order confirmed", updatedAt: "2026-10-27T10:00:00+07:00" }],
    });
  });

  test("tolerates a missing courier block", () => {
    expect(BiteshipService.mapOrder({ id: "x", status: "confirmed" })).toMatchObject({
      waybillId: null,
      trackingLink: null,
      history: [],
    });
  });

  test("returns null without an id", () => {
    expect(BiteshipService.mapOrder({ status: "confirmed" })).toBeNull();
  });
});

describe("phaseForBiteshipStatus", () => {
  test.each([
    ["confirmed", ShipmentPhase.Booked],
    ["scheduled", ShipmentPhase.Booked],
    ["allocated", ShipmentPhase.Booked],
    ["picking_up", ShipmentPhase.Booked],
    ["picked", ShipmentPhase.Shipped],
    ["in_transit", ShipmentPhase.Shipped],
    ["dropping_off", ShipmentPhase.Shipped],
    ["delivered", ShipmentPhase.Delivered],
    ["on_hold", ShipmentPhase.Attention],
    ["return_in_transit", ShipmentPhase.Attention],
    ["returned", ShipmentPhase.Attention],
    ["rejected", ShipmentPhase.Attention],
    ["courier_not_found", ShipmentPhase.Attention],
    ["cancelled", ShipmentPhase.Attention],
    ["disposed", ShipmentPhase.Attention],
    ["something_new", ShipmentPhase.Attention],
  ])("%s is %s", (status, phase) => {
    expect(phaseForBiteshipStatus(status)).toBe(phase);
  });
});

describe("BiteshipService.createOrder failures", () => {
  const ORDER_INPUT = {
    referenceId: "B01-001-1",
    courierCompany: "jne",
    courierType: "reg",
    deliveryType: "now" as const,
    deliveryDate: null,
    deliveryTime: null,
    destination: { name: "A", phone: "+62812", email: "a@b.co", address: "x", note: null, areaId: "a", postalCode: "12250" },
    origin: { contactName: "W", contactPhone: "+62811", address: "y", areaId: "o", postalCode: "15345", note: null },
  };

  test("a failed network call is a refusal with a plain reason, not a throw", async () => {
    process.env.BITESHIP_API_KEY = "biteship_test.x";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));

    await expect(BiteshipService.createOrder(ORDER_INPUT)).resolves.toEqual({
      ok: false,
      reason: "Biteship didn't answer. Try again in a minute.",
    });

    fetchSpy.mockRestore();
  });

  test("a refusal carries Biteship's own reason and code", async () => {
    process.env.BITESHIP_API_KEY = "biteship_test.x";
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ success: false, error: "Saldo tidak mencukupi", code: 40002034 }), { status: 400 }));

    await expect(BiteshipService.createOrder(ORDER_INPUT)).resolves.toEqual({ ok: false, reason: "Saldo tidak mencukupi (code 40002034)" });

    fetchSpy.mockRestore();
  });

  test("a refusal without a message still says what happened", async () => {
    process.env.BITESHIP_API_KEY = "biteship_test.x";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("<html>bad gateway</html>", { status: 502 }));

    await expect(BiteshipService.createOrder(ORDER_INPUT)).resolves.toEqual({ ok: false, reason: "Biteship answered 502 without a reason." });

    fetchSpy.mockRestore();
  });
});

describe("BiteshipService.fetchRates caching", () => {
  const PRICING_BODY = { success: true, pricing: [{ courier_code: "jne", courier_service_code: "reg", courier_name: "JNE", courier_service_name: "Reguler", price: 10000 }] };

  test("quotes an area once per ten minutes, and never caches an empty answer", async () => {
    process.env.BITESHIP_API_KEY = "biteship_test.x";
    process.env.SAMPLE_ORIGIN_CONTACT_NAME = "W";
    process.env.SAMPLE_ORIGIN_CONTACT_PHONE = "+62811";
    process.env.SAMPLE_ORIGIN_ADDRESS = "BSD";
    process.env.SAMPLE_ORIGIN_AREA_ID = "origin";
    process.env.SAMPLE_ORIGIN_POSTAL_CODE = "15345";
    BiteshipService.clearRatesCache();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify(PRICING_BODY)));

    await BiteshipService.fetchRates("area-a", 0);
    await BiteshipService.fetchRates("area-a", 9 * 60_000);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    await BiteshipService.fetchRates("area-a", 10 * 60_000);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    fetchSpy.mockImplementation(async () => new Response(JSON.stringify({ success: true, pricing: [] })));
    await BiteshipService.fetchRates("area-b", 0);
    await BiteshipService.fetchRates("area-b", 1);
    expect(fetchSpy).toHaveBeenCalledTimes(4);

    fetchSpy.mockRestore();
  });
});

describe("BiteshipService refusals", () => {
  test("throw for areas and rates, so the form offers a retry instead of saying the area has no courier", async () => {
    process.env.BITESHIP_API_KEY = "biteship_test.x";
    process.env.SAMPLE_ORIGIN_CONTACT_NAME = "W";
    process.env.SAMPLE_ORIGIN_CONTACT_PHONE = "+62811";
    process.env.SAMPLE_ORIGIN_ADDRESS = "BSD";
    process.env.SAMPLE_ORIGIN_AREA_ID = "origin";
    process.env.SAMPLE_ORIGIN_POSTAL_CODE = "15345";
    BiteshipService.clearRatesCache();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("down", { status: 503 }));

    await expect(BiteshipService.searchAreas("12110")).rejects.toThrow("503");
    await expect(BiteshipService.fetchRates("area-down")).rejects.toThrow("503");

    fetchSpy.mockRestore();
    errorSpy.mockRestore();
  });
});

describe("BiteshipService.quoteFor", () => {
  test("returns the server's price for a courier on offer, and null for one that is not", async () => {
    process.env.SAMPLE_ORIGIN_CONTACT_NAME = "WITHIN";
    process.env.SAMPLE_ORIGIN_CONTACT_PHONE = "+628111111111";
    process.env.SAMPLE_ORIGIN_ADDRESS = "BSD office";
    process.env.SAMPLE_ORIGIN_AREA_ID = "origin-area";
    process.env.SAMPLE_ORIGIN_POSTAL_CODE = "15345";
    process.env.BITESHIP_API_KEY = "test";
    BiteshipService.clearRatesCache();
    const pricing = [{ courier_code: "jne", courier_service_code: "reg", courier_name: "JNE", courier_service_name: "Reguler", price: 12000 }];
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ pricing })));

    expect((await BiteshipService.quoteFor("area-q", "jne", "reg"))?.price).toBe(16000);
    expect(await BiteshipService.quoteFor("area-q", "jne", "made-up")).toBeNull();

    fetchSpy.mockRestore();
  });
});

describe("isBookable", () => {
  test("allows no shipment or a failed one, never a live one", () => {
    expect(isBookable("paid", null)).toBe(true);
    expect(isBookable("paid", "courier_not_found")).toBe(true);
    expect(isBookable("shipped", "returned")).toBe(true);
    expect(isBookable("paid", "confirmed")).toBe(false);
    expect(isBookable("shipped", "in_transit")).toBe(false);
    expect(isBookable("pending_payment", null)).toBe(false);
    expect(isBookable("cancelled", "returned")).toBe(false);
  });
});

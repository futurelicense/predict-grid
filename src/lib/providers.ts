import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { forecast, projectSchema, type Feed } from "./core";
import { fetchFeeds, explainProject } from "./providers.server";

export const getConfiguration = createServerFn({ method: "GET" }).handler(
  () => ({
    groq: !!process.env.GROQ_API_KEY,
    fred: !!process.env.FRED_API_KEY,
    eia: !!process.env.EIA_API_KEY,
  }),
);
export const getFeeds = createServerFn({ method: "POST" })
  .validator(
    z.object({
      lat: z.number().min(24).max(50),
      lon: z.number().min(-125).max(-66),
    }),
  )
  .handler(({ data }): Promise<Record<string, Feed>> => fetchFeeds(data));
export const getExplanation = createServerFn({ method: "POST" })
  .validator(
    z.object({
      project: projectSchema,
      question: z.string().min(1).max(500),
      syntheticAlerts: z.number().int().min(0).max(3).optional(),
    }),
  )
  .handler(async ({ data }) => {
    // Always recompute on the server. Simulation inputs are explicitly synthetic;
    // only baseline requests fetch public observations.
    if (data.syntheticAlerts !== undefined)
      return explainProject(
        data.project,
        data.question,
        forecast(data.project, {
          status: "synthetic",
          count: data.syntheticAlerts,
        }),
      );
    const feeds = await fetchFeeds(data.project);
    return explainProject(
      data.project,
      data.question,
      forecast(data.project, feeds.noaa),
    );
  });

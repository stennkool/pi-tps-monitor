/**
 * TPS Monitor — Minimal tokens-per-second display in footer
 *
 * Tracks model generation speed and displays minimal TPS metric in footer.
 *
 * Features:
 *   - Minimal display: ⚡ 128 TPS
 *   - Color-coded: green (>100), yellow (50-100), red (<50)
 *   - Toggle with /tps command
 *
 * Usage: place in ~/.pi/agent/extensions/tps-monitor.ts or .pi/extensions/tps-monitor.ts
 */

import type { ExtensionAPI, ExtensionContext } from "@mariozechner/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@mariozechner/pi-tui";

interface TPSMetrics {
        lastTPS: number;
        outputTokens: number;
        duration: number;
        enabled: boolean;
}

export default function (pi: ExtensionAPI) {
        let currentCtx: ExtensionContext | undefined;
        let startTime: number = 0;
        let metrics: TPSMetrics = {
                lastTPS: 0,
                outputTokens: 0,
                duration: 0,
                enabled: true,
        };

        function getTPSColor(tps: number): string {
                if (tps > 100) return "success";
                if (tps >= 50) return "warning";
                return "error";
        }

        function formatTPS(tps: number): string {
                return Math.round(tps).toString();
        }

        function updateFooter() {
                if (!currentCtx?.hasUI) return;

                if (!metrics.enabled) {
                        currentCtx.ui.setFooter(undefined);
                        return;
                }

                currentCtx.ui.setFooter((_tui, theme, _footerData) => ({
                        dispose: () => {},
                        invalidate() {},
                        render(width: number): string[] {
                                const tpsText = `⚡ ${formatTPS(metrics.lastTPS)} TPS`;
                                const tpsColored = theme.fg(getTPSColor(metrics.lastTPS), tpsText);

                                const left = "";
                                const right = tpsColored + " ";
                                const pad = " ".repeat(Math.max(1, width - visibleWidth(left) - visibleWidth(right)));

                                return [truncateToWidth(left + pad + right, width)];
                        },
                }));
        }

        // Capture context on session start
        pi.on("session_start", async (_event, ctx) => {
                currentCtx = ctx;
                if (metrics.enabled) {
                        updateFooter();
                }
        });

        // Listen for message start (assistant message generation begins)
        pi.on("message_start", async (event, ctx) => {
                currentCtx = ctx;
                if (event.message.role === "assistant") {
                        startTime = Date.now();
                }
        });

        // Listen for message end (assistant message generation completes)
        pi.on("message_end", async (event, ctx) => {
                currentCtx = ctx;
                if (event.message.role !== "assistant") return;

                const endTime = Date.now();
                const duration = (endTime - startTime) / 1000; // in seconds

                // Get output tokens from message usage
                const usage = event.message.usage;
                const outputTokens = usage?.output || 0;

                if (outputTokens > 0 && duration > 0) {
                        metrics.lastTPS = outputTokens / duration;
                        metrics.outputTokens = outputTokens;
                        metrics.duration = duration;

                        if (metrics.enabled) {
                                updateFooter();
                        }
                }
        });

        // Command to toggle TPS display
        pi.registerCommand("tps", {
                description: "Toggle TPS display in footer",
                handler: async (_args, ctx) => {
                        currentCtx = ctx;
                        metrics.enabled = !metrics.enabled;

                        if (metrics.enabled) {
                                updateFooter();
                                if (metrics.lastTPS > 0) {
                                        ctx.ui.notify(`TPS: ${formatTPS(metrics.lastTPS)} (last response)`, "info");
                                } else {
                                        ctx.ui.notify("TPS monitor enabled", "info");
                                }
                        } else {
                                ctx.ui.setFooter(undefined);
                                ctx.ui.notify("TPS monitor disabled", "info");
                        }
                },
        });
}

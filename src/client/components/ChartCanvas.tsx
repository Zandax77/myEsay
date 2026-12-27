import React, { useEffect, useRef } from 'react';
import Chart from 'chart.js/auto';

interface ChartCanvasProps {
  type: 'bar' | 'line' | 'doughnut';
  labels: string[];
  datasets: Array<{
    label: string;
    data: number[];
    backgroundColor?: string | string[];
    borderColor?: string | string[];
    borderWidth?: number;
    tension?: number;
    fill?: boolean;
  }>;
  darkMode: boolean;
  height?: number;
  maxY?: number;
}

export function ChartCanvas({
  type,
  labels,
  datasets,
  darkMode,
  height = 240,
  maxY,
}: ChartCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (chartRef.current) {
      chartRef.current.destroy();
    }

    const textColor = darkMode ? '#94a3b8' : '#475569';
    const gridColor = darkMode ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.07)';

    chartRef.current = new Chart(canvas, {
      type,
      data: {
        labels,
        datasets,
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            labels: {
              color: textColor,
              font: {
                family: '"DM Sans", sans-serif',
                size: 12,
              },
            },
          },
        },
        scales:
          type === 'doughnut'
            ? undefined
            : {
                x: {
                  ticks: { color: textColor, font: { size: 11 } },
                  grid: { display: false },
                },
                y: {
                  beginAtZero: true,
                  max: maxY,
                  ticks: { color: textColor, font: { size: 11 } },
                  grid: { color: gridColor },
                },
              },
      },
    });

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [type, labels, datasets, darkMode, maxY]);

  return (
    <div style={{ height: `${height}px` }} className="relative w-full">
      <canvas ref={canvasRef} />
    </div>
  );
}

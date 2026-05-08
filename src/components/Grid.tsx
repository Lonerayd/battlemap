"use client";

import { Line } from "react-konva";

type GridProps = {
	x?: number;
	y?: number;
	width: number;
	height: number;
	cellSize?: number;
	stroke?: string;
	strokeWidth?: number;
	opacity?: number;
	showBorder?: boolean;
};

export default function Grid({
	x = 0,
	y = 0,
	width,
	height,
	cellSize = 50,
	stroke = "#7e848e",
	strokeWidth = 2,
	opacity = 0.4,
	showBorder = true,
}: GridProps) {
	const lines = [];

	for (let xi = x; xi <= x + width; xi += cellSize) {
		lines.push(
			<Line
				key={`v-${xi}`}
				points={[xi, y, xi, y + height]}
				stroke={stroke}
				strokeWidth={strokeWidth}
				opacity={opacity}
			/>
		);
	}

	for (let yi = y; yi <= y + height; yi += cellSize) {
		lines.push(
			<Line
				key={`h-${yi}`}
				points={[x, yi, x + width, yi]}
				stroke={stroke}
				strokeWidth={strokeWidth}
				opacity={opacity}
			/>
		);
	}

	if (showBorder) {
		lines.push(
			<Line
				key="grid-border"
				points={[x, y, x + width, y, x + width, y + height, x, y + height, x, y]}
				stroke={stroke}
				strokeWidth={Math.max(1, strokeWidth + 0.5)}
				opacity={Math.min(0.9, opacity + 0.2)}
			/>
		);
	}

	return <>{lines}</>;
}

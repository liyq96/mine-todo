package main

type screenRect struct {
	Left   int
	Top    int
	Right  int
	Bottom int
}

// clampWindowPosition keeps a window of size (width, height) within workArea
// in virtual-screen coordinates. If the window is larger than the work area along
// an axis, it aligns to the work area's top/left edge so the titlebar stays reachable.
func clampWindowPosition(x, y, width, height int, workArea screenRect) (int, int) {
	workW := workArea.Right - workArea.Left
	workH := workArea.Bottom - workArea.Top
	if workW <= 0 || workH <= 0 {
		return x, y
	}

	if width <= 0 || width >= workW {
		x = workArea.Left
	} else {
		maxX := workArea.Right - width
		if x < workArea.Left {
			x = workArea.Left
		} else if x > maxX {
			x = maxX
		}
	}

	if height <= 0 || height >= workH {
		y = workArea.Top
	} else {
		maxY := workArea.Bottom - height
		if y < workArea.Top {
			y = workArea.Top
		} else if y > maxY {
			y = maxY
		}
	}

	return x, y
}

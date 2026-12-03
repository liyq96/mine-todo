package main

import "testing"

func TestClampWindowPositionMultiMonitor(t *testing.T) {
	cases := []struct {
		name         string
		x, y, w, h   int
		work         screenRect
		wantX, wantY int
	}{
		{
			name:  "right extended monitor stays on right monitor",
			x:     2120,
			y:     140,
			w:     1080,
			h:     780,
			work:  screenRect{Left: 1920, Top: 0, Right: 3840, Bottom: 1040},
			wantX: 2120,
			wantY: 140,
		},
		{
			name:  "left extended monitor negative coordinates preserved",
			x:     -1600,
			y:     100,
			w:     1080,
			h:     780,
			work:  screenRect{Left: -1920, Top: 0, Right: 0, Bottom: 1040},
			wantX: -1600,
			wantY: 100,
		},
		{
			name:  "top extended monitor negative y preserved",
			x:     200,
			y:     -920,
			w:     1080,
			h:     780,
			work:  screenRect{Left: 0, Top: -1080, Right: 1920, Bottom: 0},
			wantX: 200,
			wantY: -920,
		},
		{
			name:  "maximised border offset clamped inside monitor work area",
			x:     1912,
			y:     -8,
			w:     1080,
			h:     780,
			work:  screenRect{Left: 1920, Top: 0, Right: 3840, Bottom: 1040},
			wantX: 1920,
			wantY: 0,
		},
		{
			name:  "off-screen coordinate clamped back onto active laptop monitor",
			x:     4120,
			y:     120,
			w:     1080,
			h:     780,
			work:  screenRect{Left: 0, Top: 0, Right: 1920, Bottom: 1040},
			wantX: 840,
			wantY: 120,
		},
		{
			name:  "oversized window aligns to work area origin",
			x:     500,
			y:     500,
			w:     1600,
			h:     1200,
			work:  screenRect{Left: 0, Top: 0, Right: 1280, Bottom: 760},
			wantX: 0,
			wantY: 0,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			gotX, gotY := clampWindowPosition(tc.x, tc.y, tc.w, tc.h, tc.work)
			if gotX != tc.wantX || gotY != tc.wantY {
				t.Fatalf("clampWindowPosition(%d,%d,%d,%d,%+v) = (%d,%d), want (%d,%d)",
					tc.x, tc.y, tc.w, tc.h, tc.work, gotX, gotY, tc.wantX, tc.wantY)
			}
		})
	}
}

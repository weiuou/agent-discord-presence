package main

import (
	"runtime"
	"testing"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"
)

func TestWindowsClassicCaption(t *testing.T) {
	if runtime.GOOS != "windows" {
		t.Skip("Windows draws its own Classic controls")
	}
	a := skinFixture(classicSkin)
	a.prefs.Language = languageEnglish
	tt := ui.NewTester(a.view, 1120, 820)
	for _, label := range []string{"Minimize window", "Maximize window", "Close window"} {
		r, ok := tt.Find(label)
		if !ok || r.Y+r.H > 44 || r.X < 980 {
			t.Fatalf("Classic caption %s: %v present=%v", label, r, ok)
		}
	}
	if a.input.rects != nil {
		t.Fatal("Classic has a shaped input region")
	}
	a.prefs.Skin = pagerSkin
	a.applySkin()
	s := windowSizeFor(pagerSkin)
	tt.SetSize(s.width, s.height)
	tt.Frame()
	if len(a.input.rects) == 0 {
		t.Fatal("missing shape")
	}
	for _, label := range windowLabels {
		r, ok := tt.Find(label)
		if !ok || !a.acceptsPoint(int(r.X+r.W/2), int(r.Y+r.H/2)) {
			t.Fatalf("skin key %s: %v present=%v", label, r, ok)
		}
	}
	a.prefs.Skin = classicSkin
	a.applySkin()
	tt.SetSize(1120, 820)
	tt.Frame()
	if a.input.rects != nil || !tt.HasText("Overview") {
		t.Fatal("Classic after skin switch")
	}
	for _, label := range []string{"Minimize window", "Maximize window", "Close window"} {
		if _, ok := tt.Find(label); !ok {
			t.Fatal("missing Classic key", label)
		}
	}
}

func TestResizeFramePreservesSkinHoles(t *testing.T) {
	shape := []mygo.Rectangle{{X: 20, Y: 30, Width: 400, Height: 260}}
	in := skinInput{rects: appendResizeFrame(shape, mygo.Rectangle{X: 10, Y: 20, Width: 460, Height: 316}, mygo.Rectangle{X: 18, Y: 20, Width: 444, Height: 307})}
	for _, p := range [][2]int{{-3, 100}, {446, 100}, {200, 309}, {200, 1}, {222, 150}} {
		if !in.acceptsPoint(p[0], p[1]) {
			t.Fatalf("resize frame or skin rejected %v", p)
		}
	}
	for _, p := range [][2]int{{4, 4}, {440, 4}, {10, 100}} {
		if in.acceptsPoint(p[0], p[1]) {
			t.Fatalf("transparent skin hole blocked %v", p)
		}
	}
	if len(shape) != 1 {
		t.Fatal("changed pure skin mask")
	}
}

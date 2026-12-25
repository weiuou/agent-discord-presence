package main

import (
	"runtime"
	"testing"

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

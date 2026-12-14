package tui

import (
	"fmt"
	"time"

	"github.com/gdamore/tcell/v2"
	"github.com/rivo/tview"
)

func (a *App) renderConnectionStatus() {
	tcp, udp, ws := "OFF", "OFF", "OFF"
	if s := a.personal; s != nil && a.tcpAddr != "" {
		tcp = s.status
	}
	if s := a.notifications; s != nil {
		udp = string(s.state)
	}
	if a.wsStatus != "" {
		ws = a.wsStatus
	}
	text := fmt.Sprintf("%s  %s  %s  %s", connectionLabel("API", a.healthText), connectionLabel("TCP", tcp), connectionLabel("UDP", udp), connectionLabel("WS", ws))
	if s := a.notifications; s != nil && time.Now().Before(s.toastUntil) {
		text += "  |  " + tview.Escape(s.toast)
	}
	a.status.SetText(text)
}

func connectionLabel(protocol, state string) string {
	color := "yellow"
	switch state {
	case "OK", "CONNECTED", "SUBSCRIBED":
		color = "green"
	case "OFFLINE":
		color = "red"
	case "OFF":
		color = "gray"
	}
	return fmt.Sprintf("[%s]%s: %s[-]", color, protocol, state)
}

func (a *App) helpShortcut(event *tcell.EventKey) bool {
	if event.Key() != tcell.KeyRune || event.Rune() != '?' {
		return false
	}
	switch a.ui.GetFocus().(type) {
	case *tview.InputField, *tview.DropDown:
		return false
	}
	return true
}

func (a *App) openHelp() {
	if a.helpFocus != nil {
		return
	}
	a.helpFocus = a.ui.GetFocus()
	panel := tview.NewTextView().SetScrollable(true).SetWordWrap(true)
	panel.SetBorder(true).SetTitle(" Help ")
	panel.SetText("F1 / ?  Help     Esc  Back     Ctrl+L  Log out     Ctrl+Q  Quit\n\n" +
		"Forms: Tab / Shift+Tab moves focus. Enter activates a button.\n" +
		"Browse: Enter searches. Ctrl+N / Ctrl+P changes page. r retries.\n" +
		"Manga Details: a adds to My Library. f follows chapter releases.\n" +
		"My Library: Enter opens details. + / - adjusts chapters. c sets a chapter. s changes status. d deletes. r refreshes or retries.\n" +
		"Discussion: Enter sends. Esc leaves the room.\n" +
		"Notifications: n toggles alerts for all manga.\n\n" +
		"While typing, use F1 for Help.")
	a.pages.AddPage("help", panel, true, true)
	a.ui.SetFocus(panel)
}

func (a *App) closeHelp() {
	if a.helpFocus == nil {
		return
	}
	focus := a.helpFocus
	a.helpFocus = nil
	a.pages.RemovePage("help")
	a.ui.SetFocus(focus)
}

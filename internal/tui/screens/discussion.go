package screens

import (
	"fmt"
	"time"

	"github.com/ThanhThien334/MangaHub/internal/client"
	"github.com/gdamore/tcell/v2"
	"github.com/rivo/tview"
)

type Discussion struct {
	*tview.Flex
	History *tview.TextView
	Input   *tview.InputField
	Message *tview.TextView
	Status  *tview.TextView
}

func NewDiscussion(room string, status *tview.TextView, onSend func(string)) *Discussion {
	d := &Discussion{
		Flex:    tview.NewFlex().SetDirection(tview.FlexRow),
		History: tview.NewTextView().SetDynamicColors(true).SetScrollable(true).SetWordWrap(true),
		Input:   tview.NewInputField().SetLabel("Message: "),
		Message: tview.NewTextView(),
		Status:  tview.NewTextView().SetText("WS: connecting"),
	}
	d.SetBorder(true).SetTitle(" Discussion: " + tview.Escape(room) + " ")
	d.Input.SetDoneFunc(func(key tcell.Key) {
		if key == tcell.KeyEnter {
			onSend(d.Input.GetText())
		}
	})
	d.AddItem(d.History, 0, 1, false).
		AddItem(d.Input, 1, 0, true).
		AddItem(d.Message, 1, 0, false).
		AddItem(d.Status, 1, 0, false).
		AddItem(tview.NewTextView().SetText("Enter: send  Esc: back"), 1, 0, false).
		AddItem(status, 1, 0, false)
	return d
}

func (d *Discussion) Append(event client.ChatEvent, ownUser string) {
	switch event.Type {
	case "chat":
		color := "white"
		if event.User == ownUser {
			color = "green"
		}
		stamp := event.TS
		if parsed, err := time.Parse(time.RFC3339, stamp); err == nil {
			stamp = parsed.Local().Format("15:04:05")
		}
		fmt.Fprintf(d.History, "[%s]%s [%s][-] %s\n", color, tview.Escape(event.User), tview.Escape(stamp), tview.Escape(event.Text))
		d.History.ScrollToEnd()
	case "system":
		fmt.Fprintf(d.History, "[gray]%s[-]\n", tview.Escape(event.Text))
		d.History.ScrollToEnd()
	case "error":
		d.Message.SetTextColor(tcell.ColorRed).SetText(event.Message)
	}
}

func (d *Discussion) SetStatus(status string) {
	d.Status.SetText("WS: " + status)
	connected := status == "connected"
	d.Input.SetFieldTextColor(tcell.ColorWhite).SetLabelColor(tcell.ColorWhite)
	d.Input.SetDisabled(!connected)
}

func (d *Discussion) SetMessage(message string, isError bool) {
	color := tcell.ColorGreen
	if isError {
		color = tcell.ColorRed
	}
	d.Message.SetTextColor(color).SetText(message)
}

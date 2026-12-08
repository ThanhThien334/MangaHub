package screens

import "github.com/rivo/tview"

func Home(status *tview.TextView) tview.Primitive {
	title := tview.NewTextView()
	title.SetText("MangaHub")
	title.SetTextAlign(tview.AlignCenter)
	title.SetBorder(true)

	body := tview.NewTextView()
	body.SetText("Welcome!\n\nq: exit")

	status.SetText("API: CHECKING")
	status.SetTextAlign(tview.AlignCenter)

	return tview.NewFlex().
		SetDirection(tview.FlexRow).
		AddItem(title, 3, 0, false).
		AddItem(body, 0, 1, false).
		AddItem(status, 1, 0, false)
}

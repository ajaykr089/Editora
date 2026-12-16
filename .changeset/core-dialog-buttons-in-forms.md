---
"@editora/core": patch
---

Every button core draws now has `type="button"`. The exported `ColorPicker`'s preset swatches, the dialog close button, and the buttons of the math, emoji and special character dialogs had no `type`, and a button without one submits the `<form>` it sits in. That bit apps that place a `ColorPicker` inside a form: picking a colour submitted it. The dialogs open on the page body, outside any form, so they now simply match. The link, image and table dialogs keep their Insert buttons as `type="submit"`, which submits only the dialog's own form.

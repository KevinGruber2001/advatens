package i18n

// translations lists every text the server sends, keyed by the English
// written at its call site. German addresses the reader neither as "du" nor
// as "Sie"; Italian uses "tu", as the app does.
var translations = []struct{ en, de, it string }{
	// Alert notifications (internal/alerting/message.go).
	{
		"[AgriNode] %s at %s",
		"[AgriNode] %s an Station %s",
		"[AgriNode] %s alla stazione %s",
	},
	{
		"[AgriNode] Resolved: %s at %s",
		"[AgriNode] Behoben: %s an Station %s",
		"[AgriNode] Risolto: %s alla stazione %s",
	},
	{
		`The alert "%s" is firing at station %s (%s).`,
		`Der Alarm „%s“ ist an der Station %s (%s) aktiv.`,
		`L'avviso «%s» è attivo alla stazione %s (%s).`,
	},
	{
		`The alert "%s" at station %s (%s) has resolved.`,
		`Der Alarm „%s“ an der Station %s (%s) ist behoben.`,
		`L'avviso «%s» alla stazione %s (%s) è risolto.`,
	},
	{
		"The station is reporting again.",
		"Die Station sendet wieder Daten.",
		"La stazione ha ripreso a inviare dati.",
	},
	{
		"No data has been received from this station for %d minutes.",
		"Von dieser Station sind seit %d Minuten keine Daten angekommen.",
		"Da %d minuti non arrivano dati da questa stazione.",
	},
	{
		"Last uplink: %s.",
		"Letzte Übertragung: %s.",
		"Ultima trasmissione: %s.",
	},
	{
		"%s is %s, below the alert threshold of %s.",
		"%s: %s, unter dem Grenzwert von %s.",
		"%s: %s, sotto la soglia di %s.",
	},
	{
		"%s is %s, above the alert threshold of %s.",
		"%s: %s, über dem Grenzwert von %s.",
		"%s: %s, sopra la soglia di %s.",
	},
	{
		"%s is back to %s (alert threshold: below %s).",
		"%s: wieder %s (Grenzwert: unter %s).",
		"%s: di nuovo %s (soglia: sotto %s).",
	},
	{
		"%s is back to %s (alert threshold: above %s).",
		"%s: wieder %s (Grenzwert: über %s).",
		"%s: di nuovo %s (soglia: sopra %s).",
	},
	{
		"Measured at %s.",
		"Gemessen am %s.",
		"Misurato il %s.",
	},
	{
		"Station: %s",
		"Station: %s",
		"Stazione: %s",
	},
	{
		"Change this alert or where it is sent: %s",
		"Diesen Alarm oder seine Zustellung ändern: %s",
		"Modifica questo avviso o dove viene inviato: %s",
	},
	{"Temperature", "Temperatur", "Temperatura"},
	{"Soil moisture", "Bodenfeuchte", "Umidità del suolo"},
	{"Humidity", "Luftfeuchtigkeit", "Umidità dell'aria"},
	{"Battery voltage", "Akkuspannung", "Tensione della batteria"},

	// The test notification (internal/alerting/notify.go).
	{
		"[AgriNode] Test notification",
		"[AgriNode] Testbenachrichtigung",
		"[AgriNode] Notifica di prova",
	},
	{
		"This is a test notification from AgriNode.",
		"Dies ist eine Testbenachrichtigung von AgriNode.",
		"Questa è una notifica di prova di AgriNode.",
	},
	{
		"If you can read this, alerts sent to this channel will reach you.",
		"Wenn diese Nachricht ankommt, funktionieren Alarme über diesen Kanal.",
		"Se riesci a leggerla, gli avvisi inviati a questo canale ti arriveranno.",
	},

	// Orchard invitations (internal/server/invite.go).
	{
		"[AgriNode] You are invited to an orchard",
		"[AgriNode] Einladung zu einer Obstanlage",
		"[AgriNode] Invito a un frutteto",
	},
	{
		"[AgriNode] You are invited to %d orchards",
		"[AgriNode] Einladung zu %d Obstanlagen",
		"[AgriNode] Invito a %d frutteti",
	},
	{
		"%s invited you to an orchard on AgriNode.",
		"%s lädt zu einer Obstanlage auf AgriNode ein.",
		"%s ti ha invitato a un frutteto su AgriNode.",
	},
	{
		"%s invited you to %d orchards on AgriNode.",
		"%s lädt zu %d Obstanlagen auf AgriNode ein.",
		"%s ti ha invitato a %d frutteti su AgriNode.",
	},
	{
		"Someone invited you to an orchard on AgriNode.",
		"Dies ist eine Einladung zu einer Obstanlage auf AgriNode.",
		"Qualcuno ti ha invitato a un frutteto su AgriNode.",
	},
	{
		"Someone invited you to %d orchards on AgriNode.",
		"Dies ist eine Einladung zu %d Obstanlagen auf AgriNode.",
		"Qualcuno ti ha invitato a %d frutteti su AgriNode.",
	},
	{
		"As viewer you can see the stations and their readings.",
		"Rolle: Betrachter – kann die Stationen und ihre Messwerte sehen.",
		"Come osservatore puoi vedere le stazioni e le loro misurazioni.",
	},
	{
		"As manager you can see the stations and their readings, and change the orchard and its stations.",
		"Rolle: Verwalter – kann die Stationen und ihre Messwerte sehen sowie die Obstanlage und ihre Stationen ändern.",
		"Come gestore puoi vedere le stazioni e le loro misurazioni e modificare il frutteto e le sue stazioni.",
	},
	{
		"To accept, sign in with this email address (%s):",
		"Zum Annehmen mit dieser E-Mail-Adresse (%s) anmelden:",
		"Per accettare, accedi con questo indirizzo email (%s):",
	},
	{
		"To accept, sign in with this email address (%s).",
		"Zum Annehmen mit dieser E-Mail-Adresse (%s) anmelden.",
		"Per accettare, accedi con questo indirizzo email (%s).",
	},
	{
		"If you did not expect this, you can ignore this email.",
		"Kommt diese E-Mail unerwartet, kann sie ignoriert werden.",
		"Se non te lo aspettavi, puoi ignorare questa email.",
	},
}

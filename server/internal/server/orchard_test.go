package server

import "testing"

func TestParcelColumns(t *testing.T) {
	if municipality, number, err := parcelColumns(nil); municipality != nil || number != nil || err != nil {
		t.Fatalf("no parcel should give no columns and no error, got %v %v %v", municipality, number, err)
	}

	for _, number := range []string{"464", "464/2", ".1384", ".12/3"} {
		municipality, got, err := parcelColumns(&Parcel{Municipality: 812, Number: number})
		if err != nil {
			t.Errorf("parcel %q should be accepted: %v", number, err)
			continue
		}
		if *municipality != 812 || *got != number {
			t.Errorf("parcel %q came back as %d %q", number, *municipality, *got)
		}
	}

	rejected := []Parcel{
		{Municipality: 0, Number: "464/2"},
		{Municipality: 812, Number: ""},
		{Municipality: 812, Number: "464/"},
		{Municipality: 812, Number: "464 2"},
		{Municipality: 812, Number: "' OR 1=1"},
		{Municipality: 812, Number: "12345678901234567"},
	}
	for _, parcel := range rejected {
		if _, _, err := parcelColumns(&parcel); err == nil {
			t.Errorf("parcel %+v should be rejected", parcel)
		}
	}
}

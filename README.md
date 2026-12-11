# Engpass-Wächter

Öffentliche Fassung eines privaten Prototyps: gebaute Web-App und tägliche Daten aus den
Lieferengpassmeldungen des BfArM (Nutzung nach § 4 Datennutzungsgesetz, Kontaktdaten entfernt).
Keine medizinische Beratung. Quellen und Lizenzen: in der App unter „Quellen und Lizenzen“.

daten/apotheken.json und daten/orte.json: Apotheken sowie PLZ-Gebiete und Orte aus OpenStreetMap, © OpenStreetMap-Mitwirkende.
Die Dateien sind abgeleitete Datenbanken und stehen unter der Open Database License (ODbL) 1.0: https://opendatacommons.org/licenses/odbl/1-0/ – https://www.openstreetmap.org/copyright

daten/rki.json: Meldefälle für Influenza und RSV, Quelle: Robert Koch-Institut (https://github.com/robert-koch-institut/Influenzafaelle_in_Deutschland,
https://github.com/robert-koch-institut/Respiratorische_Synzytialvirusfaelle_in_Deutschland), Lizenz CC BY 4.0: https://creativecommons.org/licenses/by/4.0/deed.de
Verändert: Auszug (alle Altersgruppen zusammen, letzte Meldewochen je Region); nicht vom RKI geprüft.

daten/geprueft.json: wann der Spiegel die Meldungen des BfArM zuletzt geprüft hat (geprueft, UTC) und für welchen Stand (sha256 wie in daten/stand.json).
Ändert sich beim BfArM nichts, wird nur diese Datei aktualisiert; daten/stand.json nennt weiter den letzten neuen Stand (abgerufen).

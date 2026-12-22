# Spec Delta

## ADDED Requirements

### Requirement: QR independiente del almacén
El sistema SHALL resolver el QR, el código corto y el enlace de una caja por la caja y no por el almacén, aplicando la autorización del almacén al que pertenece en ese momento, también tras un traslado.

#### Scenario: Miembro del almacén actual
- **WHEN** una persona miembro del almacén al que pertenece ahora la caja escanea su QR o abre su enlace
- **THEN** la caja se abre en ese almacén, cambiando el almacén activo si es necesario.

#### Scenario: Persona sin acceso
- **WHEN** una persona que no es miembro del almacén al que pertenece la caja escanea su QR, introduce su código o abre su enlace, incluida una caja trasladada desde uno de sus almacenes
- **THEN** ve «No tienes acceso a esta caja porque no pertenece a ninguno de tus almacenes», sin que se revelen el nombre de la caja ni su almacén, en escritorio y móvil.

#### Scenario: Escaneada recientemente
- **WHEN** una persona abre desde «Cajas escaneadas recientemente» una caja trasladada a un almacén del que no es miembro
- **THEN** ve el mismo mensaje de acceso y puede quitar la entrada de la lista.

#### Scenario: Código corto ambiguo tras el traslado
- **WHEN** el código corto conservado coincide con el de otra caja accesible a la misma persona
- **THEN** la API conserva el 409 de código ambiguo y la interfaz explica que debe usar el QR o enlace, sin elegir arbitrariamente una caja.

# Spec Delta

## ADDED Requirements

### Requirement: Envío manual de cola limitada por Contribuidores
El sistema SHALL permitir a un Contribuidor enviar manualmente comandos pendientes de stock y favoritos de un warehouse donde mantiene membresía, sin concederle operaciones administrativas de sincronización.

#### Scenario: Contribuidor reenvía ajuste de stock
- **GIVEN** un ajuste de stock pendiente por fallo de conectividad
- **WHEN** el Contribuidor inicia el envío manual al recuperar la red
- **THEN** el servidor aplica el ajuste una sola vez y el cliente retira el comando confirmado.

#### Scenario: Contribuidor intenta comando privilegiado
- **WHEN** un Contribuidor envía un comando de sync distinto de stock o favorito
- **THEN** el backend lo deniega sin aplicar cambios parciales del envío.

#### Scenario: Contribuidor sin membresía
- **WHEN** una persona retirada intenta enviar la cola del warehouse
- **THEN** el backend deniega el envío y el cliente no lo presenta como aplicado.

### Requirement: Encolado limitado a fallos de conectividad
El cliente SHALL encolar ajustes de stock y favoritos únicamente cuando falla la conectividad, y SHALL conservar el estado anterior ante una respuesta HTTP de rechazo.

#### Scenario: Fallo de conectividad
- **WHEN** una petición de ajuste o favorito falla sin respuesta del servidor por conectividad
- **THEN** el cliente encola el comando y muestra el estado optimista como pendiente.

#### Scenario: Rechazo de servidor
- **WHEN** el servidor responde 400, 403, 404, 409 o 500 a un ajuste o favorito
- **THEN** el cliente muestra el error, no encola el comando y no presenta el cambio como guardado.

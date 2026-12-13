# Spec Delta

## ADDED Requirements

### Requirement: Revalidación de fotos privadas en caché HTTP
El servidor SHALL permitir que el navegador conserve binarios de fotos privadas en una caché HTTP privada y SHALL revalidar autenticación y membresía vigente antes de reutilizar el contenido, sin servir fotos desde la caché PWA ni cuando no hay conexión.

#### Scenario: Miembro vigente reutiliza una foto sin cambios
- **GIVEN** un miembro vigente solicitó previamente una foto privada que el navegador conservó
- **WHEN** vuelve a solicitarla con un validador coincidente
- **THEN** el servidor confirma la membresía y permite reutilizar los bytes almacenados sin volver a transferir la imagen

#### Scenario: Miembro retirado solicita una foto conservada
- **GIVEN** un usuario que ya no tiene membresía conserva una foto privada
- **WHEN** solicita la foto con un validador que antes era válido
- **THEN** el servidor deniega la solicitud y no autoriza el uso de los bytes almacenados

#### Scenario: Foto modificada en el servidor
- **GIVEN** la foto asociada a una URL conservada cambia en el servidor
- **WHEN** un miembro vigente vuelve a solicitarla
- **THEN** recibe el contenido actualizado y no la versión anterior

#### Scenario: Solicitud sin conexión
- **GIVEN** el navegador conservó una foto privada y no puede contactar al servidor
- **WHEN** una vista intenta cargarla sin conexión
- **THEN** la foto no se muestra desde la caché y la carga indica que el recurso no está disponible

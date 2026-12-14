# Spec Delta

## ADDED Requirements

### Requirement: SMTP del sistema configurable por entorno
El despliegue SHALL admitir un SMTP del sistema opcional, configurado por variables de entorno, con su contraseña proporcionada como secreto y nunca incluida en el código fuente ni en manifiestos versionados.

#### Scenario: Despliegue sin SMTP del sistema
- **WHEN** el backend arranca sin las variables del SMTP del sistema
- **THEN** arranca con normalidad y los correos del sistema no se envían.

#### Scenario: Despliegue con SMTP del sistema
- **GIVEN** las variables del SMTP del sistema definidas en Compose o en Kubernetes, con la contraseña en el Secret
- **WHEN** el backend envía un correo del sistema
- **THEN** usa ese servidor, remitente y modo de cifrado (`starttls`, `ssl` o `none`) sin requerir ningún warehouse.

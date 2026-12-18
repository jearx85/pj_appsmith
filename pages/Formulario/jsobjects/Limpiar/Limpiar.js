export default {
	limpiar_pg1 () {
		buscar.setSelectedOption("");
		valor_buscar.setValue("");
		codigo_cct.setValue("");
		spoa.setValue("050016000206"); // [arreglo] con el 0 inicial, como el valor por defecto del campo
		expediente.setValue("A00");
		spoa_expediente.setValue("");
		fecha_hora_hechos.setValue("");
		oficio.setValue("");
		remitido.setSelectedOption("");
		choque_con.setSelectedOption("");
		objeto_fijo.setSelectedOption("");
		clase_accidente.setSelectedOption("");
		caso_fuga.setSelectedOption("No")
		otro_clase_accidente.setValue("");
		tipo_fiscal.setSelectedOption("");
		nombre_fiscal.setValue("");
		id_fiscal.setValue("");
	}
}
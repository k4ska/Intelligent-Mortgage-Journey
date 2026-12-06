package com.seb.mortgage;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class MortgageJourneyApplication {

	public static void main(String[] args) {
		SpringApplication.run(MortgageJourneyApplication.class, args);
	}
}
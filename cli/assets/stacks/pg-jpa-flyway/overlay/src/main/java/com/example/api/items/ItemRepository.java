package com.example.api.items;

import java.util.List;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;

interface ItemRepository extends JpaRepository<Item, Long> {

    /** By id and not by offset: items added meanwhile neither repeat nor hide others. */
    List<Item> findByIdLessThanOrderByIdDesc(long id, Limit limit);
}
